package com.swiftdrop.backend.modules.merchant.controller;

import java.math.BigDecimal;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.swiftdrop.backend.modules.merchant.dto.CreateMerchantOrderRequest;
import com.swiftdrop.backend.modules.merchant.dto.FeeCalculationRequest;
import com.swiftdrop.backend.modules.merchant.dto.FeeCalculationResponse;
import com.swiftdrop.backend.modules.merchant.dto.MerchantOrderResponse;
import com.swiftdrop.backend.modules.merchant.security.CurrentMerchantProvider;
import com.swiftdrop.backend.modules.merchant.security.MerchantSecurityConfig;
import com.swiftdrop.backend.modules.merchant.service.MerchantOrderService;
import com.swiftdrop.backend.modules.merchant.service.MerchantPricingService;
import com.swiftdrop.backend.modules.parcel.entity.ServiceType;
import com.swiftdrop.backend.modules.tracking.domain.ParcelStatus;

import jakarta.validation.Valid;

/**
 * External REST API for merchant integrations, authenticated with the X-API-KEY header only
 * (see MerchantSecurityConfig). The merchant always comes from the API key.
 */
@RestController
@RequestMapping(MerchantSecurityConfig.API_PATH)
public class MerchantApiController {

    private static final int MAX_IDEMPOTENCY_ENTRIES = 10_000;

    private final MerchantOrderService orderService;
    private final MerchantPricingService pricingService;
    private final CurrentMerchantProvider currentMerchantProvider;

    public MerchantApiController(MerchantOrderService orderService, MerchantPricingService pricingService,
                                 CurrentMerchantProvider currentMerchantProvider) {
        this.orderService = orderService;
        this.pricingService = pricingService;
        this.currentMerchantProvider = currentMerchantProvider;
    }

    private final Map<String, IdempotencyEntry> idempotencyCache = Collections.synchronizedMap(
            new LinkedHashMap<>(256, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, IdempotencyEntry> eldest) {
                    return size() > MAX_IDEMPOTENCY_ENTRIES;
                }
            });
    private final Map<String, KeyLock> idempotencyLocks = new HashMap<>();

    @PostMapping("/orders")
    public ResponseEntity<MerchantOrderResponse> createOrder(
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody CreateMerchantOrderRequest orderRequest) {
        var merchant = currentMerchantProvider.currentMerchant();
        if (idempotencyKey != null && !idempotencyKey.isBlank()) {
            String cacheKey = merchant.getId() + ":" + idempotencyKey.strip();
            OrderFingerprint fingerprint = OrderFingerprint.from(orderRequest);
            KeyLock lock = acquireKeyLock(cacheKey);
            try {
                synchronized (lock) {
                    IdempotencyEntry cached = idempotencyCache.get(cacheKey);
                    if (cached != null) {
                        if (!Objects.equals(cached.fingerprint(), fingerprint)) {
                            throw new ResponseStatusException(HttpStatus.CONFLICT,
                                    "Idempotency-Key has already been used with a different request payload.");
                        }
                        return ResponseEntity.ok(cached.response());
                    }
                    MerchantOrderResponse created = orderService.createOrder(merchant, orderRequest);
                    idempotencyCache.put(cacheKey, new IdempotencyEntry(fingerprint, created));
                    return ResponseEntity.status(HttpStatus.CREATED).body(created);
                }
            } finally {
                releaseKeyLock(cacheKey, lock);
            }
        }
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(orderService.createOrder(merchant, orderRequest));
    }

    private KeyLock acquireKeyLock(String cacheKey) {
        synchronized (idempotencyLocks) {
            KeyLock lock = idempotencyLocks.computeIfAbsent(cacheKey, ignored -> new KeyLock());
            lock.refs++;
            return lock;
        }
    }

    private void releaseKeyLock(String cacheKey, KeyLock lock) {
        synchronized (idempotencyLocks) {
            if (--lock.refs == 0) {
                idempotencyLocks.remove(cacheKey);
            }
        }
    }

    private static final class KeyLock {
        private int refs;
    }

    private record IdempotencyEntry(OrderFingerprint fingerprint, MerchantOrderResponse response) {
    }

    private record OrderFingerprint(
            String senderName,
            String pickupAddress,
            String pickupCity,
            String recipientName,
            String recipientPhone,
            String dropoffAddress,
            String dropoffCity,
            ServiceType serviceType,
            BigDecimal weightKg) {

        static OrderFingerprint from(CreateMerchantOrderRequest request) {
            return new OrderFingerprint(
                    blankToNull(request.getSenderName()),
                    strip(request.getPickupAddress()),
                    strip(request.getPickupCity()),
                    strip(request.getRecipientName()),
                    strip(request.getRecipientPhone()),
                    strip(request.getDropoffAddress()),
                    strip(request.getDropoffCity()),
                    request.getServiceType(),
                    request.getWeightKg() != null ? request.getWeightKg().stripTrailingZeros() : null);
        }

        private static String strip(String value) {
            return value == null ? null : value.strip();
        }

        private static String blankToNull(String value) {
            if (value == null || value.isBlank()) {
                return null;
            }
            return value.strip();
        }
    }

    @GetMapping("/orders/{trackingNumber}")
    public ResponseEntity<MerchantOrderResponse> getOrder(@PathVariable String trackingNumber) {
        return ResponseEntity.ok(orderService.getOrder(currentMerchantProvider.currentMerchant().getId(), trackingNumber));
    }

    @PostMapping("/orders/{trackingNumber}/cancel")
    public ResponseEntity<MerchantOrderResponse> cancelOrder(@PathVariable String trackingNumber) {
        return ResponseEntity.ok(orderService.cancelOrder(currentMerchantProvider.currentMerchant(), trackingNumber));
    }

    @GetMapping("/orders")
    public ResponseEntity<List<MerchantOrderResponse>> listOrders(
            @RequestParam(required = false) ParcelStatus status,
            @RequestParam(required = false) String search) {
        return ResponseEntity.ok(orderService.getOrders(currentMerchantProvider.currentMerchant().getId(), status, search));
    }

    @PostMapping("/calculate-fee")
    public ResponseEntity<FeeCalculationResponse> calculateFee(@Valid @RequestBody FeeCalculationRequest feeRequest) {
        return ResponseEntity.ok(pricingService.calculateFee(feeRequest));
    }
}
