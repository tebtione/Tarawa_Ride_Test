export function isDevelopmentTestPaymentVisible(
  isAuthenticated: boolean,
  serverAuthorized: boolean
): boolean {
  return isAuthenticated && serverAuthorized;
}

export function shouldRecordFinancialSettlement(paymentStatus: string): boolean {
  return paymentStatus !== 'simulated';
}

export function getPaymentMethodRequiredMessage(
  currencyCode: string,
  cashAllowed: boolean,
  developmentPaymentAvailable: boolean,
  cardPaymentsAvailable: boolean
): string {
  const methods: string[] = [];
  if (cashAllowed) methods.push(`Cash (${currencyCode})`);
  if (developmentPaymentAvailable) {
    methods.push('Development Test Payment — No Real Money');
  }
  if (cardPaymentsAvailable) methods.push(`a valid ${currencyCode} payment card`);

  if (methods.length === 0) {
    return `No payment method is currently available for ${currencyCode}.`;
  }
  if (methods.length === 1) {
    return `Select ${methods[0]} before booking a ride.`;
  }
  return `Select ${methods.slice(0, -1).join(', ')} or ${methods[methods.length - 1]} before booking a ride.`;
}