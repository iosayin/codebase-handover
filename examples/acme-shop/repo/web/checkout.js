// Cart is kept in localStorage; prices come from the page, not from the server.
const cart = JSON.parse(localStorage.getItem('cart') || '[]');

function renderCart() {
  const list = document.getElementById('cart');
  list.innerHTML = '';
  for (const item of cart) {
    const li = document.createElement('li');
    li.textContent = `${item.quantity} x ${item.sku}`;
    list.appendChild(li);
  }
}

async function submitCheckout(event) {
  event.preventDefault();
  const email = new FormData(event.target).get('email');
  const resp = await fetch('/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, items: cart, return_url: location.href }),
  });
  if (!resp.ok) {
    alert('Checkout failed, please try again.');
    return;
  }
  const { checkout_url } = await resp.json();
  location.assign(checkout_url);
}

document.getElementById('checkout').addEventListener('submit', submitCheckout);
renderCart();
