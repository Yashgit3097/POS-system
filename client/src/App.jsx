import React, { useState, useEffect, createContext, useContext, useRef, useCallback } from 'react';
import axios from 'axios';
import io from 'socket.io-client';
import {
  LayoutDashboard, ShoppingCart, Package, FileText, LogOut,
  Plus, Trash2, Search, Printer, QrCode, X, Loader2,
  TrendingUp, AlertTriangle, Box, CreditCard, User, Smartphone, Camera
} from 'lucide-react';

// --- CONFIGURATION ---
const API_URL = 'http://localhost:5000/api';
const SOCKET_URL = 'http://localhost:5000';

// --- AXIOS INSTANCE ---
const api = axios.create({
  baseURL: API_URL,
});

// Interceptor to attach token to every request dynamically
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
}, (error) => Promise.reject(error));

// --- UTILS ---
const formatCurrency = (amount) => {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR'
  }).format(amount);
};

const formatDate = (dateString) => {
  return new Date(dateString).toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
  });
};

const loadScript = (src) => {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = reject;
    document.body.appendChild(script);
  });
};

// --- QR GENERATOR (Printable Label) ---
const printProductQR = (product) => {
  const printWindow = window.open('', '_blank', 'width=400,height=500');
  if (!printWindow) {
    alert("Please allow popups to print QR codes");
    return;
  }

  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${product.qrCode}`;

  const htmlContent = `
    <html>
      <head>
        <title>QR Tag - ${product.name}</title>
        <style>
          body { font-family: 'Helvetica', sans-serif; display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100vh; margin: 0; background: #fff; }
          .tag { text-align: center; width: 100%; border: 1px dashed #ccc; padding: 10px; }
          h2 { margin: 0 0 5px 0; font-size: 14px; color: #000; }
          img { display: block; margin: 5px auto; width: 120px; height: 120px; }
          .code { font-family: monospace; font-size: 10px; margin-bottom: 5px; }
          .meta { font-size: 12px; font-weight: bold; }
          @media print {
            @page { size: auto; margin: 0mm; }
            body { margin: 10mm; }
            .tag { border: none; }
          }
        </style>
      </head>
      <body>
        <div class="tag">
          <h2>${product.name}</h2>
          <img src="${qrUrl}" alt="QR Code" />
          <div class="code">${product.qrCode}</div>
          <div class="meta">Wt: ${product.grossWeight}g</div>
        </div>
        <script>
          const img = document.querySelector('img');
          if(img.complete) { window.print(); } else { img.onload = () => { window.print(); }; }
        </script>
      </body>
    </html>
  `;

  printWindow.document.write(htmlContent);
  printWindow.document.close();
};

// --- INVOICE PDF GENERATOR (Iframe Method) ---
const generateInvoicePDF = (invoice, shopName = "Jewellery Shop") => {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.width = '0px';
  iframe.style.height = '0px';
  iframe.style.border = 'none';
  document.body.appendChild(iframe);

  const htmlContent = `
    <html>
      <head>
        <title>Invoice ${invoice.invoiceNumber}</title>
        <style>
          @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap');
          body { font-family: 'Inter', sans-serif; color: #1a1a1a; line-height: 1.5; padding: 40px; max-width: 800px; margin: 0 auto; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 40px; border-bottom: 2px solid #e5e7eb; padding-bottom: 20px; }
          .shop-info h1 { font-size: 24px; font-weight: 700; color: #D4AF37; margin: 0 0 5px 0; text-transform: uppercase; }
          .shop-info p { font-size: 12px; color: #6b7280; margin: 0; }
          .invoice-info { text-align: right; }
          .invoice-info h2 { font-size: 16px; font-weight: 600; color: #374151; margin: 0 0 5px 0; }
          .invoice-info p { font-size: 12px; color: #6b7280; margin: 0; }
          
          .bill-to { margin-bottom: 30px; }
          .bill-to h3 { font-size: 12px; font-weight: 600; text-transform: uppercase; color: #9ca3af; margin: 0 0 5px 0; }
          .bill-to p { font-size: 14px; font-weight: 600; margin: 0; }
          .bill-to span { font-size: 13px; font-weight: 400; color: #4b5563; }

          table { width: 100%; border-collapse: collapse; margin-bottom: 30px; }
          th { text-align: left; padding: 12px 8px; font-size: 11px; font-weight: 600; text-transform: uppercase; color: #6b7280; background: #f9fafb; border-bottom: 1px solid #e5e7eb; }
          td { padding: 12px 8px; font-size: 13px; border-bottom: 1px solid #e5e7eb; }
          .text-right { text-align: right; }
          
          .summary { display: flex; justify-content: flex-end; }
          .summary-box { width: 250px; }
          .row { display: flex; justify-content: space-between; margin-bottom: 8px; font-size: 13px; }
          .total-row { border-top: 2px solid #e5e7eb; padding-top: 10px; margin-top: 10px; font-weight: 700; font-size: 16px; color: #D4AF37; }
          
          .footer { margin-top: 60px; text-align: center; font-size: 11px; color: #9ca3af; border-top: 1px solid #e5e7eb; padding-top: 20px; }
        </style>
      </head>
      <body>
        <div class="header">
          <div class="shop-info">
            <h1>${shopName}</h1>
            <p>Professional Jewellery Retail</p>
          </div>
          <div class="invoice-info">
            <h2>INVOICE</h2>
            <p># ${invoice.invoiceNumber}</p>
            <p>${new Date(invoice.createdAt).toLocaleDateString()}</p>
          </div>
        </div>

        <div class="bill-to">
          <h3>Bill To</h3>
          <p>${invoice.customer?.name || 'Walk-in Customer'}</p>
          <span>${invoice.customer?.phone || ''}</span>
        </div>

        <table>
          <thead>
            <tr>
              <th>Description</th>
              <th>Purity/Code</th>
              <th class="text-right">Weight (g)</th>
              <th class="text-right">Rate</th>
              <th class="text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            ${invoice.items.map(item => `
              <tr>
                <td>${item.name}</td>
                <td style="color: #6b7280; font-family: monospace;">${item.qrCode || '-'}</td>
                <td class="text-right">${item.weight.toFixed(3)}</td>
                <td class="text-right">${formatCurrency(item.rate)}</td>
                <td class="text-right">${formatCurrency(item.amount)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <div class="summary">
          <div class="summary-box">
            <div class="row">
              <span>Subtotal</span>
              <span>${formatCurrency(invoice.subTotal)}</span>
            </div>
            <div class="row">
              <span>Tax (0%)</span>
              <span>${formatCurrency(invoice.tax || 0)}</span>
            </div>
            <div class="row total-row">
              <span>Grand Total</span>
              <span>${formatCurrency(invoice.grandTotal)}</span>
            </div>
            <div class="row" style="margin-top: 10px; color: #6b7280; font-size: 11px;">
              <span>Payment Mode</span>
              <span>${invoice.paymentMode}</span>
            </div>
          </div>
        </div>

        <div class="footer">
          Thank you for your business!
        </div>
      </body>
    </html>
  `;

  const doc = iframe.contentWindow.document;
  doc.open();
  doc.write(htmlContent);
  doc.close();

  setTimeout(() => {
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
    setTimeout(() => {
      if (document.body.contains(iframe)) document.body.removeChild(iframe);
    }, 60000);
  }, 500);
};

// --- ROUTER ---
const RouterContext = createContext();

const RouterProvider = ({ children }) => {
  const [currentPath, setCurrentPath] = useState(window.location.pathname === '/' ? '/login' : window.location.pathname);

  const navigate = (path) => {
    window.history.pushState({}, '', path);
    setCurrentPath(path);
  };

  useEffect(() => {
    const onPopState = () => setCurrentPath(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  return (
    <RouterContext.Provider value={{ currentPath, navigate }}>
      {children}
    </RouterContext.Provider>
  );
};

const useRouter = () => useContext(RouterContext);

// --- CONTEXTS ---
const AuthContext = createContext();
const SocketContext = createContext();

// --- COMPONENTS ---

const Toast = ({ message, type, onClose }) => {
  useEffect(() => {
    const timer = setTimeout(onClose, 3000);
    return () => clearTimeout(timer);
  }, [onClose]);

  const styles = {
    success: 'bg-green-600 border-green-700',
    error: 'bg-red-600 border-red-700',
    info: 'bg-blue-600 border-blue-700'
  };

  return (
    <div className={`fixed top-4 right-4 ${styles[type] || styles.info} text-white px-4 py-3 rounded-lg shadow-xl z-50 flex items-center gap-3 border`}>
      <span className="font-medium text-sm">{message}</span>
      <button onClick={onClose} className="hover:bg-white/20 rounded p-1"><X size={14} /></button>
    </div>
  );
};

const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const { navigate } = useRouter();

  useEffect(() => {
    const token = localStorage.getItem('token');
    const savedUser = localStorage.getItem('user');
    if (token && savedUser) {
      setUser(JSON.parse(savedUser));
      if (['/login', '/register', '/'].includes(window.location.pathname)) {
        navigate('/dashboard');
      }
    }
    setLoading(false);
  }, []);

  const login = async (email, password) => {
    try {
      const { data } = await api.post('/auth/login', { email, password });
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      setUser(data.user);
      navigate('/dashboard');
      return { success: true };
    } catch (error) {
      return { success: false, error: error.response?.data?.error || 'Login failed' };
    }
  };

  const register = async (userData) => {
    try {
      const { data } = await api.post('/auth/register', userData);
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      setUser(data.user);
      navigate('/dashboard');
      return { success: true };
    } catch (error) {
      return { success: false, error: error.response?.data?.error || 'Registration failed' };
    }
  };

  const logout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
    navigate('/login');
  };

  return (
    <AuthContext.Provider value={{ user, login, register, logout, loading }}>
      {!loading && children}
    </AuthContext.Provider>
  );
};

const SocketProvider = ({ children }) => {
  const [socket, setSocket] = useState(null);
  const { user } = useContext(AuthContext);

  useEffect(() => {
    if (user) {
      const token = localStorage.getItem('token');
      const newSocket = io(SOCKET_URL, {
        auth: { token },
        transports: ['websocket', 'polling']
      });

      newSocket.on('connect', () => {
        newSocket.emit('JOIN_DASHBOARD', token);
      });

      setSocket(newSocket);
      return () => newSocket.disconnect();
    } else {
      setSocket(null);
    }
  }, [user]);

  return (
    <SocketContext.Provider value={socket}>
      {children}
    </SocketContext.Provider>
  );
};

// --- PAGES ---

const LoginPage = () => {
  const { login } = useContext(AuthContext);
  const { navigate } = useRouter();
  const [formData, setFormData] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    const res = await login(formData.email, formData.password);
    if (!res.success) setError(res.error);
    setIsLoading(false);
  };

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4 font-sans">
      <div className="bg-white p-8 rounded-2xl shadow-xl w-full max-w-md border border-gray-100">
        <div className="text-center mb-8">
          <div className="w-16 h-16 bg-yellow-500 rounded-2xl mx-auto flex items-center justify-center mb-4 shadow-lg shadow-yellow-500/20">
            <Box className="text-white" size={32} />
          </div>
          <h1 className="text-3xl font-bold text-gray-800 mb-2">JewelPOS</h1>
          <p className="text-gray-500">Professional Point of Sale</p>
        </div>

        {error && (
          <div className="bg-red-50 text-red-600 p-3 rounded-lg mb-6 text-sm flex items-center gap-2 border border-red-100">
            <AlertTriangle size={16} /> {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1.5">Email Address</label>
            <input
              type="email"
              required
              className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:ring-2 focus:ring-yellow-500 focus:border-transparent outline-none transition-all bg-gray-50 focus:bg-white"
              value={formData.email}
              onChange={e => setFormData({ ...formData, email: e.target.value })}
              placeholder="admin@shop.com"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1.5">Password</label>
            <input
              type="password"
              required
              className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:ring-2 focus:ring-yellow-500 focus:border-transparent outline-none transition-all bg-gray-50 focus:bg-white"
              value={formData.password}
              onChange={e => setFormData({ ...formData, password: e.target.value })}
              placeholder="••••••••"
            />
          </div>
          <button
            type="submit"
            disabled={isLoading}
            className="w-full bg-gray-900 hover:bg-black text-white font-bold py-3.5 rounded-xl transition-all shadow-lg hover:shadow-xl flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
          >
            {isLoading ? <Loader2 className="animate-spin" size={20} /> : 'Sign In to Dashboard'}
          </button>
        </form>
        <p className="mt-6 text-center text-sm text-gray-500">
          New here? <span onClick={() => navigate('/register')} className="text-yellow-600 font-semibold cursor-pointer hover:underline">Create Shop Account</span>
        </p>
      </div>
    </div>
  );
};

const RegisterPage = () => {
  const { register } = useContext(AuthContext);
  const { navigate } = useRouter();
  const [formData, setFormData] = useState({ shopName: '', email: '', password: '', phone: '', address: '' });
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    const res = await register(formData);
    if (!res.success) setError(res.error);
    setIsLoading(false);
  };

  const Input = ({ label, ...props }) => (
    <div>
      <label className="block text-sm font-semibold text-gray-700 mb-1.5">{label}</label>
      <input
        {...props}
        className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:ring-2 focus:ring-yellow-500 focus:border-transparent outline-none transition-all bg-gray-50 focus:bg-white"
      />
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="bg-white p-8 rounded-2xl shadow-xl w-full max-w-md border border-gray-100">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-gray-800">Setup Your Shop</h1>
          <p className="text-gray-500 text-sm mt-1">Get started with JewelPOS today</p>
        </div>

        {error && <div className="bg-red-50 text-red-600 p-3 rounded-lg mb-6 text-sm border border-red-100">{error}</div>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input label="Shop Name" required value={formData.shopName} onChange={e => setFormData({ ...formData, shopName: e.target.value })} placeholder="My Jewellery Store" />
          <Input label="Email" type="email" required value={formData.email} onChange={e => setFormData({ ...formData, email: e.target.value })} />
          <Input label="Password" type="password" required value={formData.password} onChange={e => setFormData({ ...formData, password: e.target.value })} />
          <div className="grid grid-cols-2 gap-4">
            <Input label="Phone" required value={formData.phone} onChange={e => setFormData({ ...formData, phone: e.target.value })} />
            <Input label="City" value={formData.address} onChange={e => setFormData({ ...formData, address: e.target.value })} />
          </div>
          <button
            type="submit"
            disabled={isLoading}
            className="w-full bg-yellow-600 hover:bg-yellow-700 text-white font-bold py-3.5 rounded-xl transition-all shadow-md mt-2 flex items-center justify-center gap-2"
          >
            {isLoading ? <Loader2 className="animate-spin" size={20} /> : 'Create Account'}
          </button>
        </form>
        <p className="mt-6 text-center text-sm text-gray-500">
          Already have an account? <span onClick={() => navigate('/login')} className="text-yellow-600 font-semibold cursor-pointer hover:underline">Login</span>
        </p>
      </div>
    </div>
  );
};

const Dashboard = () => {
  const [stats, setStats] = useState({ todaysRevenue: 0, todaysInvoices: 0, lowStockCount: 0, totalProducts: 0 });
  const socket = useContext(SocketContext);

  const fetchStats = async () => {
    try {
      const { data } = await api.get('/dashboard/stats');
      setStats(data);
    } catch (e) { console.error("Stats error", e); }
  };

  useEffect(() => {
    fetchStats();
    if (socket) {
      socket.on('INVOICE_CREATED', fetchStats);
      socket.on('PRODUCT_ADDED', fetchStats);
      socket.on('PRODUCT_DELETED', fetchStats);
    }
    return () => {
      if (socket) {
        socket.off('INVOICE_CREATED', fetchStats);
        socket.off('PRODUCT_ADDED', fetchStats);
        socket.off('PRODUCT_DELETED', fetchStats);
      }
    };
  }, [socket]);

  const StatCard = ({ title, value, icon, color, subColor }) => (
    <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex items-center justify-between transition-all hover:shadow-md group">
      <div>
        <p className="text-gray-500 text-sm font-medium mb-1 group-hover:text-gray-700 transition-colors">{title}</p>
        <h3 className="text-2xl font-bold text-gray-800">{value}</h3>
      </div>
      <div className={`p-4 rounded-xl ${color} text-white shadow-lg ${subColor} transition-transform group-hover:scale-110`}>{icon}</div>
    </div>
  );

  return (
    <div className="p-6 lg:p-8 space-y-8 animate-fade-in max-w-7xl mx-auto">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-gray-800">Dashboard Overview</h1>
        <div className="text-sm text-gray-500 bg-white px-4 py-2 rounded-lg border border-gray-200">
          {new Date().toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <StatCard title="Today's Revenue" value={formatCurrency(stats.todaysRevenue)} icon={<TrendingUp size={24} />} color="bg-emerald-500" subColor="shadow-emerald-500/20" />
        <StatCard title="Invoices Created" value={stats.todaysInvoices} icon={<FileText size={24} />} color="bg-blue-500" subColor="shadow-blue-500/20" />
        <StatCard title="Low Stock Alerts" value={stats.lowStockCount} icon={<AlertTriangle size={24} />} color="bg-rose-500" subColor="shadow-rose-500/20" />
        <StatCard title="Total Inventory" value={stats.totalProducts} icon={<Package size={24} />} color="bg-violet-500" subColor="shadow-violet-500/20" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-8 rounded-2xl shadow-sm border border-gray-100 h-80 flex flex-col items-center justify-center text-center">
          <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mb-4"><TrendingUp size={32} className="text-gray-300" /></div>
          <h3 className="text-gray-800 font-semibold">Revenue Analytics</h3>
          <p className="text-gray-400 text-sm mt-1">Real-time revenue tracking enabled</p>
        </div>
        <div className="bg-white p-8 rounded-2xl shadow-sm border border-gray-100 h-80 flex flex-col items-center justify-center text-center">
          <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mb-4"><CreditCard size={32} className="text-gray-300" /></div>
          <h3 className="text-gray-800 font-semibold">Transactions</h3>
          <p className="text-gray-400 text-sm mt-1">Transaction history updates automatically</p>
        </div>
      </div>
    </div>
  );
};

const ProductManagement = () => {
  const [products, setProducts] = useState([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState({ name: '', netWeight: '', grossWeight: '', price: '', currentStock: '' });
  const [search, setSearch] = useState('');
  const socket = useContext(SocketContext);
  const [toast, setToast] = useState(null);
  const [loading, setLoading] = useState(false);

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (search) params.search = search;

      const { data } = await api.get('/products', { params });
      setProducts(data.products || []);
    } catch (e) {
      console.error(e);
    }
    setLoading(false);
  }, [search]);

  useEffect(() => {
    const delay = setTimeout(fetchProducts, 400); // Debounce
    return () => clearTimeout(delay);
  }, [fetchProducts]);

  useEffect(() => {
    if (socket) {
      socket.on('PRODUCT_ADDED', (p) => setProducts(prev => [p, ...prev]));
      socket.on('PRODUCT_UPDATED', (p) => setProducts(prev => prev.map(item => item._id === p._id ? p : item)));
      socket.on('PRODUCT_DELETED', (id) => setProducts(prev => prev.filter(item => item._id !== id)));
    }
    return () => {
      socket?.off('PRODUCT_ADDED');
      socket?.off('PRODUCT_UPDATED');
      socket?.off('PRODUCT_DELETED');
    }
  }, [socket]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await api.post('/products', form);
      setIsModalOpen(false);
      setForm({ name: '', netWeight: '', grossWeight: '', price: '', currentStock: '' });
      setToast({ message: 'Product Added Successfully', type: 'success' });
    } catch (err) {
      setToast({ message: 'Failed to add product', type: 'error' });
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to delete this product?')) {
      try {
        await api.delete(`/products/${id}`);
        setToast({ message: 'Product Deleted', type: 'success' });
      } catch (e) {
        setToast({ message: 'Failed to delete', type: 'error' });
      }
    }
  };

  return (
    <div className="p-6 h-full flex flex-col max-w-7xl mx-auto w-full">
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}

      <div className="flex flex-col sm:flex-row justify-between items-center mb-6 gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Inventory</h1>
          <p className="text-gray-500 text-sm">Manage your stock and items</p>
        </div>
        <div className="flex gap-3 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
            <input
              className="w-full pl-10 pr-4 py-2.5 border rounded-xl focus:ring-2 focus:ring-yellow-500 outline-none bg-white shadow-sm"
              placeholder="Search by name..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <button
            onClick={() => setIsModalOpen(true)}
            className="bg-gray-900 text-white px-5 py-2.5 rounded-xl hover:bg-black flex items-center gap-2 shadow-lg transition-all"
          >
            <Plus size={18} /> Add
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden flex-1 flex flex-col">
        <div className="overflow-x-auto flex-1">
          <table className="w-full text-left">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="p-4 pl-6 text-sm font-semibold text-gray-600">Product Name</th>
                <th className="p-4 text-sm font-semibold text-gray-600">QR Code</th>
                <th className="p-4 text-sm font-semibold text-gray-600">Stock</th>
                <th className="p-4 text-sm font-semibold text-gray-600">Weight (g)</th>
                <th className="p-4 text-sm font-semibold text-gray-600 text-right pr-6">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading && products.length === 0 ? (
                <tr><td colSpan="5" className="p-10 text-center text-gray-400"><Loader2 className="animate-spin mx-auto mb-2" />Loading inventory...</td></tr>
              ) : products.map(p => (
                <tr key={p._id} className="hover:bg-gray-50/80 transition-colors">
                  <td className="p-4 pl-6 font-medium text-gray-800">{p.name}</td>
                  <td className="p-4"><span className="text-xs font-mono text-gray-600 bg-gray-100 px-2 py-1 rounded border border-gray-200">{p.qrCode}</span></td>
                  <td className="p-4">
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${p.currentStock <= 5 ? 'bg-red-50 text-red-600 border border-red-100' : 'bg-emerald-50 text-emerald-600 border border-emerald-100'}`}>
                      {p.currentStock} Units
                    </span>
                  </td>
                  <td className="p-4 text-gray-600">{p.grossWeight}</td>
                  <td className="p-4 text-right pr-6 flex justify-end gap-2">
                    <button
                      onClick={() => printProductQR(p)}
                      className="text-gray-400 hover:text-blue-600 hover:bg-blue-50 p-2 rounded-lg transition-colors"
                      title="Print QR Code"
                    >
                      <QrCode size={18} />
                    </button>
                    <button onClick={() => handleDelete(p._id)} className="text-gray-400 hover:text-red-500 hover:bg-red-50 p-2 rounded-lg transition-colors" title="Delete Product">
                      <Trash2 size={18} />
                    </button>
                  </td>
                </tr>
              ))}
              {!loading && products.length === 0 && (
                <tr>
                  <td colSpan="5" className="p-16 text-center text-gray-400">
                    <Package size={48} className="mx-auto mb-3 opacity-20" />
                    No products found. Add one to get started.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6 transform transition-all scale-100">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-gray-800">Add New Product</h2>
              <button onClick={() => setIsModalOpen(false)} className="text-gray-400 hover:text-gray-600 bg-gray-50 p-1 rounded-full"><X size={20} /></button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1.5 text-gray-700">Product Name</label>
                <input required className="w-full border border-gray-200 rounded-xl px-3 py-2.5 focus:ring-2 focus:ring-yellow-500 outline-none"
                  value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. 22K Gold Necklace" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1.5 text-gray-700">Net Weight (g)</label>
                  <input type="number" step="0.001" required className="w-full border border-gray-200 rounded-xl px-3 py-2.5 outline-none focus:ring-2 focus:ring-yellow-500"
                    value={form.netWeight} onChange={e => setForm({ ...form, netWeight: e.target.value })} />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1.5 text-gray-700">Gross Weight (g)</label>
                  <input type="number" step="0.001" required className="w-full border border-gray-200 rounded-xl px-3 py-2.5 outline-none focus:ring-2 focus:ring-yellow-500"
                    value={form.grossWeight} onChange={e => setForm({ ...form, grossWeight: e.target.value })} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1.5 text-gray-700">Price (Opt)</label>
                  <input type="number" className="w-full border border-gray-200 rounded-xl px-3 py-2.5 outline-none focus:ring-2 focus:ring-yellow-500"
                    value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1.5 text-gray-700">Stock Qty</label>
                  <input type="number" required className="w-full border border-gray-200 rounded-xl px-3 py-2.5 outline-none focus:ring-2 focus:ring-yellow-500"
                    value={form.currentStock} onChange={e => setForm({ ...form, currentStock: e.target.value })} />
                </div>
              </div>
              <button type="submit" className="w-full bg-yellow-600 text-white font-bold py-3.5 rounded-xl hover:bg-yellow-700 mt-4 shadow-lg">
                Save Product
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

const POSBilling = () => {
  const user = JSON.parse(localStorage.getItem("user"));
  const [cart, setCart] = useState([]);
  const [todaysRate, setTodaysRate] = useState(7250);
  const [customer, setCustomer] = useState({ name: '', phone: '' });
  const [paymentMode, setPaymentMode] = useState('CASH');
  const [manualCode, setManualCode] = useState('');
  const [scannerActive, setScannerActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState(null);
  const [libLoaded, setLibLoaded] = useState(false);

  const scannerRef = useRef(null);
  const socket = useContext(SocketContext);

  useEffect(() => {
    loadScript("https://unpkg.com/html5-qrcode")
      .then(() => setLibLoaded(true))
      .catch(() => console.error("Failed to load scanner lib"));
  }, []);

  useEffect(() => {
    if (socket) {
      socket.on('ITEM_SCANNED', (item) => {
        addToCart(item);
      });
    }
    return () => socket?.off('ITEM_SCANNED');
  }, [socket, cart]);

  useEffect(() => {
    if (scannerActive && libLoaded && !scannerRef.current) {
      if (window.Html5QrcodeScanner) {
        const scanner = new window.Html5QrcodeScanner(
          "reader", { fps: 10, qrbox: 250 }, false
        );
        scanner.render(onScanSuccess, (err) => console.log(err));
        scannerRef.current = scanner;
      }
    }
    return () => {
      if (scannerRef.current) {
        scannerRef.current.clear().catch(console.error);
        scannerRef.current = null;
      }
    };
  }, [scannerActive, libLoaded]);

  const onScanSuccess = async (decodedText) => {
    try {
      const { data } = await api.get(`/scan/${decodedText}`);
      addToCart(data);
    } catch (err) {
      setToast({ message: 'Product not found', type: 'error' });
    }
  };

  const handleManualAdd = async (e) => {
    e.preventDefault();
    if (!manualCode) return;
    try {
      const { data } = await api.get(`/scan/${manualCode}`);
      addToCart(data);
      setManualCode('');
    } catch (err) {
      setToast({ message: 'Invalid Code', type: 'error' });
    }
  };

  const addToCart = (product) => {
    // 1. Strict Stock Check - matches backend logic
    if (product.currentStock < 1) {
      setToast({ message: 'Out of Stock! Cannot add item.', type: 'error' });
      return;
    }

    // 2. Strict Duplicate Check
    setCart(prev => {
      const exists = prev.find(p => p._id === product._id);
      if (exists) {
        setToast({ message: 'Item already in cart', type: 'info' });
        return prev;
      }
      setToast({ message: `${product.name} Added!`, type: 'success' });
      return [...prev, product];
    });
  };

  const removeFromCart = (id) => {
    setCart(prev => prev.filter(item => item._id !== id));
  };

  const calculateTotal = () => {
    return cart.reduce((acc, item) => acc + (item.grossWeight * todaysRate), 0);
  };

  const handleCheckout = async () => {
    if (cart.length === 0) return;
    setLoading(true);
    try {
      // 3. Payload Construction according to Backend V2.2
      // The backend expects an array of objects, where each object has at least an _id.
      // It pulls the rest of the details from the DB.
      const simplifiedItems = cart.map(item => ({
        _id: item._id
      }));

      const payload = {
        customerName: customer.name,
        customerPhone: customer.phone,
        todaysRate: Number(todaysRate),
        items: simplifiedItems,
        paymentMode
      };

      const { data } = await api.post('/invoices', payload);

      // Use the returned invoice data (which is fully populated by backend)
      generateInvoicePDF(data, user?.shopName || "Jewellery Shop");

      setCart([]);
      setCustomer({ name: '', phone: '' });
      setToast({ message: 'Invoice Created Successfully', type: 'success' });
    } catch (err) {
      console.error(err);
      setToast({ message: err.response?.data?.error || 'Checkout Failed', type: 'error' });
    }
    setLoading(false);
  };

  return (
    <div className="h-full flex flex-col lg:flex-row gap-6 p-4 max-w-7xl mx-auto w-full">
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}

      {/* LEFT: Scanner & Product Input */}
      <div className="lg:w-1/3 flex flex-col gap-6">
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100">
          <h2 className="font-bold text-gray-800 mb-4 flex items-center gap-2">
            <Camera className="text-yellow-600" size={20} /> Scan Product
          </h2>

          <div className="bg-gray-100 rounded-xl overflow-hidden relative min-h-[250px] flex items-center justify-center">
            {scannerActive ? (
              libLoaded ? (
                <div id="reader" className="w-full h-full"></div>
              ) : (
                <div className="flex flex-col items-center text-gray-400">
                  <Loader2 className="animate-spin mb-2" />
                  <span className="text-xs">Loading Scanner...</span>
                </div>
              )
            ) : (
              <div onClick={() => setScannerActive(true)} className="flex flex-col items-center justify-center cursor-pointer hover:opacity-70 transition-opacity p-8 text-center">
                <QrCode size={48} className="text-gray-300 mb-3" />
                <p className="font-semibold text-gray-600">Tap to Start Camera</p>
                <p className="text-xs text-gray-400 mt-1">Requires camera permission</p>
              </div>
            )}
          </div>

          <button
            onClick={() => setScannerActive(!scannerActive)}
            className={`w-full mt-4 py-2.5 rounded-xl font-semibold text-sm transition-colors ${scannerActive ? 'bg-red-50 text-red-600 border border-red-100' : 'bg-gray-900 text-white shadow-lg'}`}
          >
            {scannerActive ? 'Stop Scanner' : 'Activate Camera'}
          </button>
        </div>

        <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 flex-1">
          <h2 className="font-bold text-gray-800 mb-4">Manual Entry</h2>
          <form onSubmit={handleManualAdd} className="flex gap-2 mb-6">
            <input
              className="flex-1 border border-gray-200 rounded-xl px-4 py-2.5 outline-none focus:ring-2 focus:ring-yellow-500"
              placeholder="Enter QR Code..."
              value={manualCode}
              onChange={e => setManualCode(e.target.value)}
            />
            <button type="submit" className="bg-gray-100 text-gray-800 px-4 rounded-xl hover:bg-gray-200 border border-gray-200">
              <Plus size={20} />
            </button>
          </form>

          <div>
            <label className="text-xs font-bold text-gray-400 uppercase tracking-wider">Today's Rate (per gram)</label>
            <div className="flex items-center gap-2 mt-2 bg-yellow-50/50 p-3 rounded-xl border border-yellow-100">
              <span className="text-lg font-bold text-yellow-600">₹</span>
              <input
                type="number"
                className="text-2xl font-bold text-gray-800 w-full outline-none bg-transparent"
                value={todaysRate}
                onChange={e => setTodaysRate(e.target.value)}
              />
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT: Cart & Billing */}
      <div className="lg:w-2/3 bg-white rounded-2xl shadow-xl shadow-gray-200/50 border border-gray-100 flex flex-col h-[calc(100vh-2rem)] lg:h-auto overflow-hidden">
        {/* Header */}
        <div className="p-5 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
          <h2 className="font-bold text-lg flex items-center gap-2 text-gray-800">
            <ShoppingCart className="text-yellow-600" /> Current Bill
          </h2>
          <span className="bg-yellow-100 text-yellow-800 px-3 py-1 rounded-full text-xs font-bold shadow-sm">
            {cart.length} Items
          </span>
        </div>

        {/* Cart Items */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-white">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-gray-400">
              <div className="w-20 h-20 bg-gray-50 rounded-full flex items-center justify-center mb-4">
                <ShoppingCart size={32} className="opacity-30" />
              </div>
              <p>Cart is empty</p>
              <p className="text-sm">Scan items to begin billing</p>
            </div>
          ) : (
            cart.map((item, idx) => (
              <div key={idx} className="flex justify-between items-center p-4 bg-white border border-gray-100 rounded-xl hover:shadow-md transition-shadow group">
                <div>
                  <p className="font-bold text-gray-800">{item.name}</p>
                  <p className="text-xs text-gray-500 font-mono bg-gray-50 px-1 rounded w-fit mt-1">{item.qrCode}</p>
                </div>
                <div className="flex items-center gap-6">
                  <div className="text-right">
                    <p className="text-xs text-gray-500">{item.grossWeight}g x ₹{todaysRate}</p>
                    <p className="font-bold text-gray-800 text-lg">{formatCurrency(item.grossWeight * todaysRate)}</p>
                  </div>
                  <button onClick={() => removeFromCart(item._id)} className="text-gray-300 hover:text-red-500 p-2 transition-colors">
                    <Trash2 size={18} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="p-6 bg-gray-50 border-t border-gray-100 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <input
              className="border border-gray-200 rounded-xl px-4 py-2.5 outline-none focus:ring-1 focus:ring-yellow-500 bg-white"
              placeholder="Customer Name"
              value={customer.name}
              onChange={e => setCustomer({ ...customer, name: e.target.value })}
            />
            <input
              className="border border-gray-200 rounded-xl px-4 py-2.5 outline-none focus:ring-1 focus:ring-yellow-500 bg-white"
              placeholder="Phone Number"
              value={customer.phone}
              onChange={e => setCustomer({ ...customer, phone: e.target.value })}
            />
          </div>

          <div className="flex justify-between items-center py-2">
            <span className="text-sm font-semibold text-gray-600">Payment Mode</span>
            <div className="flex gap-2">
              {['CASH', 'UPI', 'CARD'].map(mode => (
                <button
                  key={mode}
                  onClick={() => setPaymentMode(mode)}
                  className={`px-3 py-1 text-xs font-bold rounded-lg border ${paymentMode === mode ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-500 border-gray-200'}`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-between items-center pt-2 border-t border-gray-200">
            <span className="text-xl font-bold text-gray-800">Grand Total</span>
            <span className="text-3xl font-bold text-yellow-600">{formatCurrency(calculateTotal())}</span>
          </div>

          <button
            onClick={handleCheckout}
            disabled={cart.length === 0 || loading}
            className={`w-full py-4 rounded-xl font-bold text-lg text-white shadow-xl transition-all flex justify-center items-center gap-2 mt-2
                    ${cart.length === 0 ? 'bg-gray-300 cursor-not-allowed shadow-none' : 'bg-gray-900 hover:bg-black hover:scale-[1.01]'}`}
          >
            {loading ? <Loader2 className="animate-spin" /> : <><Printer size={20} /> Generate Invoice</>}
          </button>
        </div>
      </div>
    </div>
  );
};

const InvoiceHistory = () => {
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const { user } = useContext(AuthContext);

  useEffect(() => {
    const fetchInvoices = async () => {
      try {
        const { data } = await api.get('/invoices');
        setInvoices(data.invoices);
      } catch (e) { console.error(e) }
      setLoading(false);
    };
    fetchInvoices();
  }, []);

  return (
    <div className="p-6 lg:p-8 space-y-6 max-w-7xl mx-auto w-full">
      <div>
        <h1 className="text-2xl font-bold text-gray-800">Invoice History</h1>
        <p className="text-gray-500 text-sm">View past transactions</p>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        {loading ? (
          <div className="p-16 text-center text-gray-400 flex flex-col items-center">
            <Loader2 className="animate-spin mb-2" />
            Loading history...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="p-4 pl-6 text-sm font-semibold text-gray-600">Invoice #</th>
                  <th className="p-4 text-sm font-semibold text-gray-600">Date</th>
                  <th className="p-4 text-sm font-semibold text-gray-600">Customer</th>
                  <th className="p-4 text-sm font-semibold text-gray-600">Amount</th>
                  <th className="p-4 text-sm font-semibold text-gray-600">Mode</th>
                  <th className="p-4 text-sm font-semibold text-gray-600 text-right pr-6">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {invoices.map(inv => (
                  <tr key={inv._id} className="hover:bg-gray-50 transition-colors">
                    <td className="p-4 pl-6 font-mono text-sm font-medium text-yellow-600">{inv.invoiceNumber}</td>
                    <td className="p-4 text-sm text-gray-600">{formatDate(inv.createdAt)}</td>
                    <td className="p-4 font-medium text-gray-800">{inv.customer?.name || 'Walk-in'}</td>
                    <td className="p-4 font-bold text-gray-800">{formatCurrency(inv.grandTotal)}</td>
                    <td className="p-4"><span className="text-xs font-bold text-gray-500 bg-gray-100 px-2 py-1 rounded">{inv.paymentMode}</span></td>
                    <td className="p-4 text-right pr-6">
                      <button
                        onClick={() => generateInvoicePDF(inv, user?.shopName)}
                        className="text-gray-400 hover:text-yellow-600 transition-colors p-2 hover:bg-yellow-50 rounded-lg"
                        title="Print Invoice"
                      >
                        <Printer size={18} />
                      </button>
                    </td>
                  </tr>
                ))}
                {invoices.length === 0 && (
                  <tr><td colSpan="6" className="p-10 text-center text-gray-400">No invoices found</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

// --- LAYOUT ---
const Sidebar = () => {
  const { logout, user } = useContext(AuthContext);
  const { currentPath, navigate } = useRouter();

  const menu = [
    { icon: LayoutDashboard, label: 'Dashboard', path: '/dashboard' },
    { icon: ShoppingCart, label: 'POS Billing', path: '/pos' },
    { icon: Package, label: 'Inventory', path: '/products' },
    { icon: FileText, label: 'History', path: '/invoices' },
  ];

  return (
    <div className="w-20 lg:w-64 bg-white border-r border-gray-200 h-screen flex flex-col transition-all duration-300 z-20 shadow-xl lg:shadow-none">
      <div className="p-6 flex items-center gap-3 mb-2">
        <div className="w-9 h-9 bg-gray-900 rounded-xl flex items-center justify-center text-white font-bold text-xl shadow-lg shadow-gray-900/20">J</div>
        <h1 className="text-lg font-bold text-gray-800 hidden lg:block tracking-tight">JewelPOS</h1>
      </div>

      <nav className="flex-1 px-3 space-y-1 mt-2">
        {menu.map((item) => (
          <button
            key={item.path}
            onClick={() => navigate(item.path)}
            className={`w-full flex items-center gap-3 px-3 py-3 rounded-xl transition-all duration-200 group
                            ${currentPath === item.path ? 'bg-yellow-50 text-yellow-700 font-semibold' : 'text-gray-500 hover:bg-gray-50 hover:text-gray-900'}`}
          >
            <item.icon size={22} className={`transition-colors ${currentPath === item.path ? 'text-yellow-600' : 'text-gray-400 group-hover:text-gray-600'}`} />
            <span className="hidden lg:block text-sm">{item.label}</span>
          </button>
        ))}
      </nav>

      <div className="p-4 border-t border-gray-100 bg-gray-50/50">
        <div className="hidden lg:flex items-center gap-3 mb-4 px-2">
          <div className="w-9 h-9 rounded-full bg-white border border-gray-200 flex items-center justify-center shadow-sm">
            <User size={16} className="text-gray-400" />
          </div>
          <div className="flex-1 overflow-hidden">
            <p className="text-sm font-bold text-gray-800 truncate">{user?.shopName || 'Shop Owner'}</p>
            <p className="text-xs text-gray-500 truncate">{user?.email}</p>
          </div>
        </div>
        <button
          onClick={logout}
          className="w-full flex items-center gap-3 px-3 py-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors"
        >
          <LogOut size={20} />
          <span className="hidden lg:block text-sm font-medium">Sign Out</span>
        </button>
      </div>
    </div>
  );
};

const ProtectedLayout = ({ children }) => {
  return (
    <div className="flex h-screen bg-gray-50 overflow-hidden font-sans">
      <Sidebar />
      <main className="flex-1 overflow-auto relative">
        {children}
      </main>
    </div>
  );
};

// --- MAIN APP COMPONENT ---
function App() {
  return (
    <RouterContext.Consumer>
      {(context) => {
        if (!context) {
          return (
            <RouterProvider>
              <AppContent />
            </RouterProvider>
          );
        }
        return <AppContent />;
      }}
    </RouterContext.Consumer>
  );
}

const AppContent = () => {
  const { currentPath } = useRouter();

  const renderPage = () => {
    switch (currentPath) {
      case '/login': return <LoginPage />;
      case '/register': return <RegisterPage />;
      case '/dashboard': return <ProtectedLayout><Dashboard /></ProtectedLayout>;
      case '/pos': return <ProtectedLayout><POSBilling /></ProtectedLayout>;
      case '/products': return <ProtectedLayout><ProductManagement /></ProtectedLayout>;
      case '/invoices': return <ProtectedLayout><InvoiceHistory /></ProtectedLayout>;
      default: return <LoginPage />;
    }
  };

  return (
    <AuthProvider>
      <SocketProvider>
        {renderPage()}
      </SocketProvider>
    </AuthProvider>
  );
};

export default App;