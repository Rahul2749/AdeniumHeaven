let cashfreeScript
async function loadCashfree() {
  if (window.Cashfree) return
  if (!cashfreeScript)
    cashfreeScript = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js'
      script.onload = resolve
      script.onerror = () => {
        cashfreeScript = null
        script.remove()
        reject(new Error('Cashfree could not open. Your order is saved.'))
      }
      document.head.append(script)
    })
  await cashfreeScript
}
export async function openPayment(checkout) {
  if (checkout?.provider === 'phonepe') {
    const url = new URL(checkout.redirectUrl)
    if (
      url.protocol !== 'https:' ||
      !(url.hostname === 'phonepe.com' || url.hostname.endsWith('.phonepe.com'))
    )
      throw new Error('Invalid PhonePe checkout address.')
    window.location.assign(url.href)
  } else if (checkout?.provider === 'cashfree') {
    if (
      !['sandbox', 'production'].includes(checkout.mode) ||
      !checkout.sessionId
    )
      throw new Error('Cashfree session is unavailable.')
    await loadCashfree()
    const result = await window
      .Cashfree({ mode: checkout.mode })
      .checkout({
        paymentSessionId: checkout.sessionId,
        redirectTarget: '_self',
      })
    if (result?.error)
      throw new Error(
        'Payment could not be completed. Check the saved order before retrying.',
      )
  } else throw new Error('Choose an available payment provider.')
}
