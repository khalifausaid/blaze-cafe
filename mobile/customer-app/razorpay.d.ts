declare module 'react-native-razorpay' {
  const checkout: {
    open(options: { key: string; amount: number; currency: 'INR'; order_id: string; name: string }): Promise<{
      razorpay_order_id: string;
      razorpay_payment_id: string;
      razorpay_signature: string;
    }>;
  };
  export default checkout;
}
