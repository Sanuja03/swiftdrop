import { expect, it, describe, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import MerchantPortal from '../pages/MerchantPortal';
import { merchantApi } from '../services/merchantApi';

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: { role: 'ROLE_MERCHANT', email: 'merchant@store.lk' } }),
}));

vi.mock('../services/merchantApi', () => ({
  merchantApi: {
    getProfile: vi.fn(),
    getStats: vi.fn(),
    getOrders: vi.fn(),
    getActiveZones: vi.fn(),
    calculateFee: vi.fn(),
    createOrder: vi.fn(),
    cancelOrder: vi.fn(),
    regenerateApiKey: vi.fn(),
    updateWebhook: vi.fn(),
    getWebhookConfig: vi.fn(),
    rotateWebhookSecret: vi.fn(),
    testWebhook: vi.fn(),
    getWebhookLogs: vi.fn(),
    registerMerchant: vi.fn(),
    listAdminMerchants: vi.fn(),
    approveMerchant: vi.fn(),
  },
}));

vi.mock('@/features/notifications/pages/MyNotifications', () => ({
  default: () => <div data-testid="notifications-panel">Notifications List</div>,
}));

describe('MerchantPortal Component Tests', () => {
  const mockProfile = {
    id: 'merchant-uuid-1',
    businessName: 'Apex Fashion Store',
    registrationNumber: 'PV-84920',
    contactPhone: '0771234567',
    businessAddress: '100 Galle Road, Colombo 03',
    registrationStatus: 'APPROVED',
    apiKey: 'sdp_live_abc123xyz789livekey',
    webhookUrl: 'https://apexfashion.lk/webhook',
    webhookConfigured: true,
  };

  const mockStats = {
    totalOrders: 42,
    activeShipments: 14,
    deliveredOrders: 25,
    pendingOrders: 3,
    cancelledOrders: 2,
  };

  const mockOrders = [
    {
      id: 'ord-1',
      trackingNumber: 'SDP-20261120-X8J2P4',
      recipientName: 'Kasun Perera',
      recipientPhone: '0779876543',
      dropoffAddress: '12 Kandy Road',
      dropoffCity: 'Kandy',
      pickupAddress: '100 Galle Rd',
      pickupCity: 'Colombo',
      serviceType: 'EXPRESS',
      weightKg: 2.5,
      fee: 1250.0,
      status: 'CREATED',
      statusLabel: 'Pending Pickup',
      cancellable: true,
      createdAt: '2026-11-20T10:00:00Z',
    },
    {
      id: 'ord-2',
      trackingNumber: 'SDP-20261120-M3K9P1',
      recipientName: 'Nimali Silva',
      recipientPhone: '0712345678',
      dropoffAddress: '55 Beach Rd',
      dropoffCity: 'Galle',
      pickupAddress: '100 Galle Rd',
      pickupCity: 'Colombo',
      serviceType: 'STANDARD',
      weightKg: 1.0,
      fee: 750.0,
      status: 'PICKED_UP',
      statusLabel: 'Picked Up by Courier',
      cancellable: false,
      createdAt: '2026-11-20T08:30:00Z',
    },
  ];

  const mockZones = [
    { id: '1', name: 'Colombo', code: 'CMB' },
    { id: '2', name: 'Gampaha', code: 'GMP' },
    { id: '3', name: 'Kandy', code: 'KDY' },
    { id: '4', name: 'Galle', code: 'GLE' },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    merchantApi.getProfile.mockResolvedValue(mockProfile);
    merchantApi.getWebhookConfig.mockResolvedValue({ url: mockProfile.webhookUrl, configured: true });
    merchantApi.updateWebhook.mockResolvedValue({ url: mockProfile.webhookUrl, configured: true });
    merchantApi.getStats.mockResolvedValue(mockStats);
    merchantApi.getOrders.mockResolvedValue(mockOrders);
    merchantApi.getActiveZones.mockResolvedValue(mockZones);
    merchantApi.calculateFee.mockResolvedValue({
      serviceType: 'STANDARD',
      weightKg: 2.0,
      pickupCity: 'Colombo',
      dropoffCity: 'Kandy',
      baseFee: 500.0,
      weightCharge: 200.0,
      zoneSurcharge: 250.0,
      totalFee: 950.0,
      currency: 'LKR',
      estimatedDeliveryTime: '1 - 3 business days',
    });
    merchantApi.getWebhookLogs.mockResolvedValue([]);
  });

  it('1. Renders Merchant Dashboard with all 5 real-time KPI metric tracking cards', async () => {
    render(
      <MemoryRouter>
        <MerchantPortal />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Merchant Analytics & Performance/)).toBeInTheDocument();
    expect(screen.getByText('Apex Fashion Store')).toBeInTheDocument();

    // Check KPI cards
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByText('Total Orders')).toBeInTheDocument();

    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getAllByText('Pending Pickup')[0]).toBeInTheDocument();

    expect(screen.getByText('14')).toBeInTheDocument();
    expect(screen.getByText('Active Shipments')).toBeInTheDocument();

    expect(screen.getByText('25')).toBeInTheDocument();
    expect(screen.getByText('Delivered Orders')).toBeInTheDocument();

    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('Cancelled Orders')).toBeInTheDocument();
  });

  it('2. Navigates to Fee Calculator tab and calculates live quotes with active zone matrix', async () => {
    render(
      <MemoryRouter>
        <MerchantPortal />
      </MemoryRouter>
    );

    const calcTabBtn = (await screen.findAllByRole('button', { name: /Fee Calculator/ }))[0];
    fireEvent.click(calcTabBtn);

    expect(await screen.findByText(/Instant Pricing & Delivery Fee Calculator/)).toBeInTheDocument();
    expect(screen.getByText(/Live Fee Breakdown/)).toBeInTheDocument();
    expect(await screen.findByText(/LKR 950.00/)).toBeInTheDocument();

    // Test clicking "Book Parcel with this Quote"
    const bookWithQuoteBtn = screen.getByRole('button', { name: /Book Parcel with this Quote/ });
    fireEvent.click(bookWithQuoteBtn);

    expect(screen.getByText(/Manual Parcel Booking/)).toBeInTheDocument();
  });

  it('3. Navigates to My Orders and handles safe cancellation for CREATED orders', async () => {
    merchantApi.cancelOrder.mockResolvedValue({ id: 'ord-1', status: 'CANCELLED' });

    render(
      <MemoryRouter>
        <MerchantPortal />
      </MemoryRouter>
    );

    const ordersTabBtn = (await screen.findAllByRole('button', { name: /My Orders/ }))[0];
    fireEvent.click(ordersTabBtn);

    expect(await screen.findByText(/Order Lifecycle & Live Management/)).toBeInTheDocument();
    expect(screen.getByText('SDP-20261120-X8J2P4')).toBeInTheDocument();
    expect(screen.getByText('SDP-20261120-M3K9P1')).toBeInTheDocument();

    // The CREATED order has Cancel button
    const cancelBtn = screen.getAllByRole('button', { name: 'Cancel' })[0];
    fireEvent.click(cancelBtn);

    // Cancel modal appears explaining courier de-allocation
    expect(await screen.findByText(/Confirm Order Cancellation/)).toBeInTheDocument();
    expect(screen.getByText(/Courier De-allocation Guarantee/)).toBeInTheDocument();

    const confirmCancelBtn = screen.getByRole('button', { name: /Confirm Single-Click Cancellation/ });
    fireEvent.click(confirmCancelBtn);

    await waitFor(() => {
      expect(merchantApi.cancelOrder).toHaveBeenCalledWith('merchant-uuid-1', 'SDP-20261120-X8J2P4');
    });
  });

  it('4. Confirms streamlined merchant navigation without Developer API tab', async () => {
    render(
      <MemoryRouter>
        <MerchantPortal />
      </MemoryRouter>
    );

    // Confirms Developer API tab is removed for merchant user experience
    expect(screen.queryByRole('button', { name: /Developer API/ })).toBeNull();
    // Confirms core tabs are present
    expect(screen.getAllByRole('button', { name: /Dashboard/ })[0]).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Fee Calculator/ })[0]).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /My Orders/ })[0]).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Book Delivery/ })[0]).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Store Integration/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Business Profile/ })).toBeInTheDocument();
  });

  it('shows only a newly generated secret and preserves the business profile on save', async () => {
    merchantApi.updateWebhook.mockResolvedValue({ url: mockProfile.webhookUrl, configured: true, secret: 'whsec_new_once' });
    render(<MemoryRouter><MerchantPortal /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /Store Integration/ }));
    expect(await screen.findByLabelText('New webhook signing secret')).toHaveValue('');
    expect(screen.getByLabelText('New webhook signing secret')).toHaveAttribute('readonly');
    await waitFor(() => expect(screen.getByRole('button', { name: /Save Settings/ })).not.toBeDisabled());
    fireEvent.click(screen.getByRole('button', { name: /Save Settings/ }));
    await waitFor(() => expect(screen.getByLabelText('New webhook signing secret')).toHaveValue('whsec_new_once'));
    expect(merchantApi.updateWebhook).toHaveBeenCalledWith(mockProfile.id, { url: mockProfile.webhookUrl });
    fireEvent.click(screen.getByRole('button', { name: /Business Profile/ }));
    expect(await screen.findByText('PV-84920')).toBeInTheDocument();
    expect(screen.getByText('100 Galle Road, Colombo 03')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Store Integration/ }));
    merchantApi.updateWebhook.mockResolvedValue({ url: mockProfile.webhookUrl, configured: true });
    fireEvent.click(screen.getByRole('button', { name: /Save Settings/ }));
    await waitFor(() => expect(screen.getByLabelText('New webhook signing secret')).toHaveValue(''));
  });

  it('requires explicit confirmation before rotating a signing secret', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    merchantApi.rotateWebhookSecret.mockResolvedValue({ url: mockProfile.webhookUrl, configured: true, secret: 'whsec_rotated_once' });
    render(<MemoryRouter><MerchantPortal /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /Store Integration/ }));
    const rotate = await screen.findByRole('button', { name: 'Rotate signing secret' });
    await waitFor(() => expect(rotate).not.toBeDisabled());
    fireEvent.click(rotate);
    expect(merchantApi.rotateWebhookSecret).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    fireEvent.click(rotate);
    await waitFor(() => expect(screen.getByLabelText('New webhook signing secret')).toHaveValue('whsec_rotated_once'));
    expect(merchantApi.rotateWebhookSecret).toHaveBeenCalledTimes(1);
    confirm.mockRestore();
  });

  it('renders the delivery engine status, response code and payload in history', async () => {
    merchantApi.getWebhookLogs.mockResolvedValue([{ id: 'delivery-1', trackingNumber: 'SDP-TEST',
      eventType: 'parcel.status_changed', endpointUrl: mockProfile.webhookUrl, status: 'DELIVERED',
      lastResponseCode: 204, lastError: null, attemptCount: 2, createdAt: '2026-11-21T12:00:00Z',
      payload: '{"id":"event-1","type":"parcel.status_changed","data":{"trackingNumber":"SDP-TEST"}}' }]);
    render(<MemoryRouter><MerchantPortal /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /Store Integration/ }));
    expect(await screen.findByText('DELIVERED')).toBeInTheDocument();
    expect(screen.getByText('204')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Inspect' }));
    expect(await screen.findByText(/"id": "event-1"/)).toBeInTheDocument();
  });

  it('loads webhook settings and history even when unrelated dashboard stats fail', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      merchantApi.getStats.mockRejectedValue(new Error('Stats unavailable'));
      render(<MemoryRouter><MerchantPortal /></MemoryRouter>);
      fireEvent.click(await screen.findByRole('button', { name: /Store Integration/ }));
      expect(await screen.findByDisplayValue(mockProfile.webhookUrl)).toBeInTheDocument();
      await waitFor(() => expect(merchantApi.getWebhookLogs).toHaveBeenCalledWith(mockProfile.id));
      expect(await screen.findByText(/No status updates sent yet/)).toBeInTheDocument();
    } finally {
      consoleError.mockRestore();
    }
  });

  it('preserves a newly issued secret when history or order filters are refreshed', async () => {
    merchantApi.updateWebhook.mockResolvedValue({ url: mockProfile.webhookUrl, configured: true, secret: 'whsec_copy_before_leaving' });
    render(<MemoryRouter><MerchantPortal /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /Store Integration/ }));
    const save = screen.getByRole('button', { name: /Save Settings/ });
    await waitFor(() => expect(save).not.toBeDisabled());
    fireEvent.click(save);
    await waitFor(() => expect(screen.getByLabelText('New webhook signing secret')).toHaveValue('whsec_copy_before_leaving'));
    const calls = merchantApi.getWebhookLogs.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: /Refresh Logs/ }));
    await waitFor(() => expect(merchantApi.getWebhookLogs.mock.calls.length).toBe(calls + 1));
    expect(screen.getByLabelText('New webhook signing secret')).toHaveValue('whsec_copy_before_leaving');
    expect(merchantApi.getWebhookConfig).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /My Orders/ }));
    fireEvent.change(screen.getByPlaceholderText(/Search by tracking/), { target: { value: 'SDP-TEST' } });
    await waitFor(() => expect(merchantApi.getOrders).toHaveBeenCalledWith(mockProfile.id, 'ALL', 'SDP-TEST'));
    fireEvent.click(screen.getByRole('button', { name: /Store Integration/ }));
    expect(screen.getByLabelText('New webhook signing secret')).toHaveValue('whsec_copy_before_leaving');
    expect(merchantApi.getWebhookConfig).toHaveBeenCalledTimes(1);
  });

  it('keeps a successful ping result when the subsequent history request fails', async () => {
    merchantApi.testWebhook.mockResolvedValue({ success: true, statusCode: 204, message: 'Ping succeeded (HTTP 204)', latencyMs: 5 });
    render(<MemoryRouter><MerchantPortal /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /Store Integration/ }));
    const testButton = screen.getByRole('button', { name: /Test Connection/ });
    await waitFor(() => expect(testButton).not.toBeDisabled());
    await waitFor(() => expect(merchantApi.getWebhookLogs).toHaveBeenCalledTimes(1));
    merchantApi.getWebhookLogs.mockRejectedValue(new Error('History unavailable'));
    fireEvent.click(testButton);
    expect(await screen.findByText(/Connection Test Successful/)).toBeInTheDocument();
    expect(await screen.findByText(/Unable to load delivery history: History unavailable/)).toBeInTheDocument();
    expect(screen.queryByText(/Connection Test Failed/)).not.toBeInTheDocument();
    expect(screen.queryByText(/No status updates sent yet/)).not.toBeInTheDocument();
    merchantApi.getWebhookLogs.mockResolvedValue([]);
    fireEvent.click(screen.getByRole('button', { name: /Refresh Logs/ }));
    expect(await screen.findByText(/No status updates sent yet/)).toBeInTheDocument();
    expect(screen.queryByText(/Unable to load delivery history/)).not.toBeInTheDocument();
  });

  it('shows loading and configuration errors without permitting writes, and supports retry', async () => {
    let rejectConfiguration;
    merchantApi.getWebhookConfig.mockReturnValueOnce(new Promise((resolve, reject) => { rejectConfiguration = reject; }));
    render(<MemoryRouter><MerchantPortal /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /Store Integration/ }));
    expect(await screen.findByText('Loading webhook settings...')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save Settings/ })).toBeDisabled();
    await act(async () => { rejectConfiguration(new Error('Forbidden')); });
    expect(await screen.findByText(/Unable to load webhook settings: Forbidden/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save Settings/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Rotate signing secret' })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Test Connection/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading settings' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Save Settings/ })).not.toBeDisabled());
    expect(screen.queryByText(/Unable to load webhook settings/)).not.toBeInTheDocument();
  });

  it('displays backend URL validation failures without fabricating a secret', async () => {
    merchantApi.updateWebhook.mockRejectedValue(new Error('Webhook URL must use a public address'));
    render(<MemoryRouter><MerchantPortal /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /Store Integration/ }));
    const save = screen.getByRole('button', { name: /Save Settings/ });
    await waitFor(() => expect(save).not.toBeDisabled());
    fireEvent.click(save);
    expect(await screen.findByText('Webhook URL must use a public address')).toBeInTheDocument();
    expect(screen.getByLabelText('New webhook signing secret')).toHaveValue('');
  });

  it('does not load configuration or delivery history before merchant approval', async () => {
    merchantApi.getProfile.mockResolvedValue({ ...mockProfile, registrationStatus: 'PENDING' });
    render(<MemoryRouter><MerchantPortal /></MemoryRouter>);
    await waitFor(() => expect(merchantApi.getOrders).toHaveBeenCalled());
    expect(merchantApi.getWebhookConfig).not.toHaveBeenCalled();
    expect(merchantApi.getWebhookLogs).not.toHaveBeenCalled();
  });

  it('5. Navigates to Store Integration tab and triggers live connection test', async () => {
    merchantApi.testWebhook.mockResolvedValue({
      success: true,
      statusCode: 200,
      message: 'Ping succeeded (HTTP 200)',
      latencyMs: 84,
      responseBody: '{"ok":true}',
    });

    render(
      <MemoryRouter>
        <MerchantPortal />
      </MemoryRouter>
    );

    const storeTabBtn = await screen.findByRole('button', { name: /Store Integration/ });
    fireEvent.click(storeTabBtn);

    expect(await screen.findByText(/Store Connection Settings/)).toBeInTheDocument();
    expect(await screen.findByDisplayValue('https://apexfashion.lk/webhook')).toBeInTheDocument();

    // Trigger Test Connection
    const testBtn = screen.getByRole('button', { name: /Test Connection/ });
    await waitFor(() => expect(testBtn).not.toBeDisabled());
    fireEvent.click(testBtn);

    await waitFor(() => {
      expect(merchantApi.testWebhook).toHaveBeenCalledWith('merchant-uuid-1', 'https://apexfashion.lk/webhook');
    });

    expect(await screen.findByText(/Connection Test Successful/)).toBeInTheDocument();
    expect(screen.getByText(/Response Time: 84 ms/)).toBeInTheDocument();
  });

  it('6. Shows the real machine API endpoint in Custom Website / API guide and accurate unsaved webhook dot', async () => {
    merchantApi.getProfile.mockResolvedValue({ ...mockProfile, webhookUrl: null, webhookConfigured: false });
    merchantApi.getWebhookConfig.mockResolvedValue({ url: null, configured: false });

    render(
      <MemoryRouter>
        <MerchantPortal />
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole('button', { name: /Store Integration/ }));
    fireEvent.click(await screen.findByText(/Custom Website \/ API/));

    expect(screen.getByText('/api/v1/merchant/api/v1/orders', { exact: false })).toBeInTheDocument();
    expect(screen.queryByText('/api/v1/external/merchant/orders', { exact: false })).not.toBeInTheDocument();

    const urlInput = screen.getByPlaceholderText('https://your-store.com/api/order-updates');
    fireEvent.change(urlInput, { target: { value: 'https://httpbin.org/post' } });
    const badge = screen.getByText(/Webhook not configured/);
    expect(badge).toHaveTextContent('⚪');
    expect(badge).not.toHaveTextContent('🟢');
  });

  it('7. Transitions legacy profile-less registration to pending review state without triggering a 403 reload', async () => {
    merchantApi.getProfile.mockRejectedValueOnce(Object.assign(new Error('Not Found'), { isNotFound: true }));
    merchantApi.registerMerchant.mockResolvedValue({
      id: 'new-merchant-id',
      businessName: 'New Legacy Shop',
      registrationStatus: 'PENDING',
    });

    render(
      <MemoryRouter>
        <MerchantPortal />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Register New Merchant Profile/)).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Your company or store name'), { target: { value: 'New Legacy Shop' } });
    fireEvent.change(screen.getByPlaceholderText('e.g. PV-123456'), { target: { value: 'PV-999' } });
    fireEvent.change(screen.getByPlaceholderText('e.g. 0112345678'), { target: { value: '0771234567' } });
    fireEvent.change(screen.getByPlaceholderText('Registered commercial address'), { target: { value: '10 Galle Rd' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Registration Application' }));

    expect(await screen.findByText(/Registration submitted for 'New Legacy Shop'\. Status: PENDING review\./)).toBeInTheDocument();
    expect(await screen.findByText(/Account Under Admin Review/)).toBeInTheDocument();
    expect(merchantApi.getProfile).toHaveBeenCalledTimes(1);
  });
});
