import React, { useState, useEffect } from 'react';
import axios from 'axios';

const API = '';  // nginx proxies to api-gateway

// ── Helpers ───────────────────────────────────────────────
const authHeader = (token) => ({ Authorization: `Bearer ${token}` });

const s = {
  wrap:    { maxWidth: 960, margin: '0 auto', padding: '24px 16px', fontFamily: 'system-ui,sans-serif' },
  header:  { display: 'flex', justifyContent: 'space-between', alignItems: 'center',
             borderBottom: '2px solid #e2e8f0', paddingBottom: 16, marginBottom: 28 },
  title:   { fontSize: 26, fontWeight: 700, color: '#1a202c', margin: 0 },
  tabs:    { display: 'flex', gap: 8, marginBottom: 24 },
  tab:     { padding: '8px 18px', borderRadius: 8, border: '1px solid #e2e8f0',
             background: '#f8fafc', cursor: 'pointer', fontSize: 14, fontWeight: 500 },
  tabOn:   { background: '#4f46e5', color: '#fff', border: '1px solid #4f46e5' },
  card:    { background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12,
             padding: '20px 24px', marginBottom: 14, boxShadow: '0 1px 3px rgba(0,0,0,.05)' },
  input:   { width: '100%', padding: '9px 13px', border: '1px solid #cbd5e0', borderRadius: 8,
             fontSize: 14, boxSizing: 'border-box', marginBottom: 10 },
  btn:     { padding: '9px 18px', borderRadius: 8, border: 'none', cursor: 'pointer',
             fontSize: 14, fontWeight: 600 },
  btnP:    { background: '#4f46e5', color: '#fff' },
  btnD:    { background: '#ef4444', color: '#fff', fontSize: 12, padding: '5px 11px' },
  btnG:    { background: '#22c55e', color: '#fff', fontSize: 12, padding: '5px 11px' },
  btnSec:  { background: '#f1f5f9', color: '#475569' },
  badge:   { display: 'inline-block', padding: '2px 8px', borderRadius: 9999,
             fontSize: 11, fontWeight: 600 },
  err:     { color: '#dc2626', fontSize: 13, marginBottom: 8 },
  grid:    { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(220px,1fr))', gap: 14 },
  label:   { fontSize: 12, color: '#64748b', marginBottom: 4 },
};

// ── Auth Page ─────────────────────────────────────────────
function AuthPage({ onLogin }) {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ username: '', email: '', password: '' });
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault(); setErr(''); setLoading(true);
    try {
      if (mode === 'register') {
        await axios.post('/auth/register', form);
        setMode('login'); setErr('Registered! Please log in.');
      } else {
        const { data } = await axios.post('/auth/login', { email: form.email, password: form.password });
        onLogin(data.token, data.user);
      }
    } catch (e) { setErr(e.response?.data?.error || 'Error'); }
    setLoading(false);
  }

  return (
    <div style={{ ...s.wrap, maxWidth: 400, marginTop: 80 }}>
      <div style={s.card}>
        <h2 style={{ textAlign: 'center', marginTop: 0 }}>🛍️ ShopFlow</h2>
        {err && <p style={s.err}>{err}</p>}
        <form onSubmit={submit}>
          {mode === 'register' && (
            <input style={s.input} placeholder="Username"
              value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} />
          )}
          <input style={s.input} placeholder="Email" type="email"
            value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
          <input style={s.input} placeholder="Password" type="password"
            value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} />
          <button style={{ ...s.btn, ...s.btnP, width: '100%' }} disabled={loading}>
            {loading ? '...' : mode === 'login' ? 'Login' : 'Register'}
          </button>
        </form>
        <p style={{ textAlign: 'center', fontSize: 13, color: '#64748b', marginTop: 14 }}>
          {mode === 'login' ? "No account? " : "Have account? "}
          <span style={{ color: '#4f46e5', cursor: 'pointer' }}
            onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setErr(''); }}>
            {mode === 'login' ? 'Register' : 'Login'}
          </span>
        </p>
      </div>
    </div>
  );
}

// ── Products Tab ──────────────────────────────────────────
function Products({ token }) {
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState([]);
  const [err, setErr] = useState('');
  const [ordering, setOrdering] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => { fetchProducts(); }, [search]);

  async function fetchProducts() {
    try {
      const { data } = await axios.get(`/products${search ? `?search=${search}` : ''}`);
      setProducts(data);
    } catch { setErr('Failed to load products'); }
  }

  function addToCart(p) {
    setCart(prev => {
      const ex = prev.find(x => x.id === p.id);
      if (ex) return prev.map(x => x.id === p.id ? { ...x, qty: x.qty + 1 } : x);
      return [...prev, { ...p, qty: 1 }];
    });
  }

  async function placeOrder() {
    if (!cart.length) return;
    setOrdering(true); setErr(''); setMsg('');
    try {
      const decoded = JSON.parse(atob(token.split('.')[1]));
      await axios.post('/orders', {
        user_id: decoded.id,
        items: cart.map(c => ({ product_id: c.id, quantity: c.qty })),
      }, { headers: authHeader(token) });
      setCart([]);
      setMsg('Order placed successfully!');
      fetchProducts();
    } catch (e) { setErr(e.response?.data?.error || 'Order failed'); }
    setOrdering(false);
  }

  const total = cart.reduce((s, c) => s + c.price * c.qty, 0);

  return (
    <div>
      {err && <p style={s.err}>{err}</p>}
      {msg && <p style={{ color: '#16a34a', fontSize: 13, marginBottom: 8 }}>{msg}</p>}
      <input style={s.input} placeholder="Search products..."
        value={search} onChange={e => setSearch(e.target.value)} />

      <div style={s.grid}>
        {products.map(p => (
          <div key={p.id} style={s.card}>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>{p.name}</div>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 8 }}>{p.category}</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: '#4f46e5', marginBottom: 8 }}>
              ${parseFloat(p.price).toFixed(2)}
            </div>
            <div style={{ fontSize: 12, color: p.stock > 0 ? '#16a34a' : '#dc2626', marginBottom: 10 }}>
              {p.stock > 0 ? `${p.stock} in stock` : 'Out of stock'}
            </div>
            <button style={{ ...s.btn, ...s.btnP, width: '100%', fontSize: 13 }}
              disabled={p.stock === 0} onClick={() => addToCart(p)}>
              Add to cart
            </button>
          </div>
        ))}
      </div>

      {cart.length > 0 && (
        <div style={{ ...s.card, marginTop: 20, background: '#f8fafc' }}>
          <h3 style={{ marginTop: 0 }}>Cart ({cart.length} items)</h3>
          {cart.map(c => (
            <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between',
              fontSize: 14, padding: '4px 0' }}>
              <span>{c.name} × {c.qty}</span>
              <span>${(c.price * c.qty).toFixed(2)}</span>
            </div>
          ))}
          <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: 10, marginTop: 10,
            display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>Total: ${total.toFixed(2)}</strong>
            <button style={{ ...s.btn, ...s.btnP }} onClick={placeOrder} disabled={ordering}>
              {ordering ? 'Placing...' : 'Place Order'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Orders Tab ────────────────────────────────────────────
function Orders({ token }) {
  const [orders, setOrders] = useState([]);
  const [err, setErr] = useState('');

  useEffect(() => { fetchOrders(); }, []);

  async function fetchOrders() {
    try {
      const decoded = JSON.parse(atob(token.split('.')[1]));
      const { data } = await axios.get(`/orders?user_id=${decoded.id}`,
        { headers: authHeader(token) });
      setOrders(data);
    } catch { setErr('Failed to load orders'); }
  }

  const statusColor = {
    pending: '#fef9c3', confirmed: '#dbeafe',
    shipped: '#ede9fe', delivered: '#dcfce7', cancelled: '#fee2e2'
  };

  return (
    <div>
      {err && <p style={s.err}>{err}</p>}
      {orders.length === 0 && <p style={{ color: '#94a3b8' }}>No orders yet.</p>}
      {orders.map(o => (
        <div key={o.id} style={s.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <span style={{ fontWeight: 600 }}>Order #{o.id}</span>
              <span style={{ ...s.badge, background: statusColor[o.status] || '#f1f5f9',
                color: '#475569', marginLeft: 10 }}>{o.status}</span>
            </div>
            <span style={{ fontWeight: 700, color: '#4f46e5' }}>
              ${parseFloat(o.total_amount).toFixed(2)}
            </span>
          </div>
          <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 6 }}>
            {new Date(o.created_at).toLocaleString()}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Profile Tab ───────────────────────────────────────────
function Profile({ token, user }) {
  const [form, setForm] = useState({ full_name: '', phone: '', address: '' });
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    axios.get(`/users/${user.id}/profile`, { headers: authHeader(token) })
      .then(({ data }) => setForm({
        full_name: data.full_name || '',
        phone: data.phone || '',
        address: data.address || '',
      }))
      .catch(() => {});
  }, []);

  async function save(e) {
    e.preventDefault(); setErr(''); setSaved(false);
    try {
      await axios.post(`/users/${user.id}/profile`, form, { headers: authHeader(token) });
      setSaved(true);
    } catch { setErr('Failed to save'); }
  }

  return (
    <div style={{ maxWidth: 480 }}>
      <div style={s.card}>
        <h3 style={{ marginTop: 0 }}>Profile — {user.username}</h3>
        {err && <p style={s.err}>{err}</p>}
        {saved && <p style={{ color: '#16a34a', fontSize: 13 }}>Saved!</p>}
        <form onSubmit={save}>
          <div style={s.label}>Full name</div>
          <input style={s.input} value={form.full_name}
            onChange={e => setForm({ ...form, full_name: e.target.value })} />
          <div style={s.label}>Phone</div>
          <input style={s.input} value={form.phone}
            onChange={e => setForm({ ...form, phone: e.target.value })} />
          <div style={s.label}>Address</div>
          <textarea style={{ ...s.input, height: 80, resize: 'vertical' }} value={form.address}
            onChange={e => setForm({ ...form, address: e.target.value })} />
          <button style={{ ...s.btn, ...s.btnP }}>Save Profile</button>
        </form>
      </div>
    </div>
  );
}

// ── Main App ──────────────────────────────────────────────
export default function App() {
  const [token, setToken] = useState(localStorage.getItem('sf_token'));
  const [user, setUser]   = useState(JSON.parse(localStorage.getItem('sf_user') || 'null'));
  const [tab, setTab]     = useState('products');

  function onLogin(t, u) {
    setToken(t); setUser(u);
    localStorage.setItem('sf_token', t);
    localStorage.setItem('sf_user', JSON.stringify(u));
  }

  function logout() {
    setToken(null); setUser(null);
    localStorage.removeItem('sf_token');
    localStorage.removeItem('sf_user');
  }

  if (!token) return <AuthPage onLogin={onLogin} />;

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h1 style={s.title}>🛍️ ShopFlow</h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 14, color: '#64748b' }}>
            Hello, <b>{user?.username}</b>
          </span>
          <button style={{ ...s.btn, ...s.btnSec }} onClick={logout}>Logout</button>
        </div>
      </div>

      <div style={s.tabs}>
        {['products', 'orders', 'profile'].map(t => (
          <button key={t} style={{ ...s.tab, ...(tab === t ? s.tabOn : {}) }}
            onClick={() => setTab(t)}>
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {tab === 'products' && <Products token={token} />}
      {tab === 'orders'   && <Orders   token={token} />}
      {tab === 'profile'  && <Profile  token={token} user={user} />}
    </div>
  );
}