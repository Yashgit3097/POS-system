/**
 * ====================================================================
 * PROFESSIONAL POS BACKEND SYSTEM v2.2 (Super Simplified)
 * Stack: Node.js | Express | MongoDB | Socket.io | JWT
 * Notes: No Validations, No Transactions, No Strict Stock Checks.
 * ====================================================================
 */

require('dotenv').config();
const express = require("express");
const http = require("http");
const socketIo = require("socket.io");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const cors = require("cors");
const { v4: uuidv4 } = require("uuid");

// --- CONFIGURATION ---
const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI || "mongodb://localhost:27017/pos_pro_system";
const JWT_SECRET = process.env.JWT_SECRET || "simple_secret_key";

// --- APP INITIALIZATION ---
const app = express();
const server = http.createServer(app);
const io = socketIo(server, { 
  cors: { origin: "*", methods: ["GET", "POST"] },
  pingTimeout: 60000 
});

// --- MIDDLEWARE ---
// 1. CORS (Allow all origins for easier dev)
app.use(cors({ origin: "*" })); 

// 2. Body Parsing (Increased limit just in case)
app.use(express.json({ limit: '50mb' })); 

// --- MODELS ---

// User (Shop Owner) Model
const UserSchema = new mongoose.Schema({
  shopName: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true },
  password: { type: String, required: true, select: false },
  phone: { type: String, default: "" },
  address: { type: String, default: "" },
  settings: {
    currency: { type: String, default: 'INR' },
    lowStockThreshold: { type: Number, default: 5 }
  }
}, { timestamps: true });

// Product Model
const ProductSchema = new mongoose.Schema({
  adminId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  name: { type: String, required: true },
  qrCode: { type: String, unique: true, required: true, index: true },
  netWeight: { type: Number, default: 0 },
  grossWeight: { type: Number, default: 0 },
  currentStock: { type: Number, default: 0 }, 
  price: { type: Number, default: 0 }, 
  isDeleted: { type: Boolean, default: false }
}, { timestamps: true });

// Invoice Model
const InvoiceSchema = new mongoose.Schema({
  adminId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  invoiceNumber: { type: String, required: true },
  customer: {
    name: { type: String, default: "Walk-in" },
    phone: String,
    address: String
  },
  items: [{
    productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product" },
    name: String,
    qrCode: String,
    weight: Number,
    rate: Number,
    amount: Number
  }],
  todaysRate: { type: Number, required: true },
  subTotal: { type: Number, required: true },
  tax: { type: Number, default: 0 },
  discount: { type: Number, default: 0 },
  grandTotal: { type: Number, required: true },
  paymentMode: { type: String, default: 'CASH' }
}, { timestamps: true });

InvoiceSchema.index({ adminId: 1, createdAt: -1 });

const User = mongoose.model("User", UserSchema);
const Product = mongoose.model("Product", ProductSchema);
const Invoice = mongoose.model("Invoice", InvoiceSchema);

// --- AUTH MIDDLEWARE ---
const protect = async (req, res, next) => {
  let token;
  if (req.headers.authorization && req.headers.authorization.startsWith("Bearer")) {
    token = req.headers.authorization.split(" ")[1];
  }

  if (!token) return res.status(401).json({ error: "Not authorized, no token" });

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = await User.findById(decoded.id).select("-password");
    if (!req.user) return res.status(401).json({ error: "User not found" });
    next();
  } catch (err) {
    return res.status(401).json({ error: "Token failed" });
  }
};

// --- ROUTES ---

// 1. Auth Routes
app.post("/api/auth/register", async (req, res) => {
  try {
    const { shopName, email, password, phone, address } = req.body;
    
    // Check existing
    const userExists = await User.findOne({ email });
    if (userExists) return res.status(400).json({ error: "User already exists" });

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Create user
    const user = await User.create({ shopName, email, password: hashedPassword, phone, address });
    
    // Generate token
    const token = jwt.sign({ id: user._id }, JWT_SECRET, { expiresIn: "30d" });

    res.status(201).json({ token, user: { id: user._id, shopName: user.shopName, email: user.email } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server Error during registration" });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    
    // Basic check
    if (!email || !password) return res.status(400).json({ error: "Please provide credentials" });

    const user = await User.findOne({ email }).select("+password");
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ error: "Invalid credentials" });
    }

    const token = jwt.sign({ id: user._id }, JWT_SECRET, { expiresIn: "30d" });
    res.json({ token, user: { id: user._id, shopName: user.shopName, email: user.email } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server Error during login" });
  }
});

// 2. Product Routes
app.get("/api/products", protect, async (req, res) => {
  try {
    const { search, page = 1, limit = 50 } = req.query;
    const query = { adminId: req.user._id, isDeleted: false };
    
    if (search) {
      // Simple regex search
      query.name = { $regex: search, $options: "i" };
    }

    const products = await Product.find(query)
      .limit(Number(limit))
      .skip((Number(page) - 1) * Number(limit))
      .sort({ createdAt: -1 })
      .lean();

    const count = await Product.countDocuments(query);
    res.json({ products, totalPages: Math.ceil(count / limit), currentPage: Number(page) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/products", protect, async (req, res) => {
  try {
    // Auto-generate QR if not provided or just rely on UUID
    const qrCode = `PROD-${Date.now().toString(36).toUpperCase()}-${uuidv4().slice(0, 4).toUpperCase()}`;

    const product = await Product.create({
      ...req.body,
      qrCode,
      adminId: req.user._id
    });

    // Notify frontend
    io.to(req.user._id.toString()).emit("PRODUCT_ADDED", product);
    res.status(201).json(product);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put("/api/products/:id", protect, async (req, res) => {
  try {
    const product = await Product.findOneAndUpdate(
      { _id: req.params.id, adminId: req.user._id },
      req.body,
      { new: true } // Removed runValidators for easier updates
    );
    if (!product) return res.status(404).json({ error: "Product not found" });
    
    io.to(req.user._id.toString()).emit("PRODUCT_UPDATED", product);
    res.json(product);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/api/products/:id", protect, async (req, res) => {
  try {
    const product = await Product.findOneAndUpdate(
      { _id: req.params.id, adminId: req.user._id },
      { isDeleted: true },
      { new: true }
    );
    if (!product) return res.status(404).json({ error: "Product not found" });

    io.to(req.user._id.toString()).emit("PRODUCT_DELETED", req.params.id);
    res.json({ message: "Product archived" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Scan Endpoint
app.get("/api/scan/:qrCode", protect, async (req, res) => {
  try {
    const product = await Product.findOne({ 
      qrCode: req.params.qrCode, 
      adminId: req.user._id,
      isDeleted: false 
    });

    if (!product) return res.status(404).json({ error: "Product not found" });

    io.to(req.user._id.toString()).emit("ITEM_SCANNED", product);
    res.json(product);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 3. Invoice & Billing Routes (SUPER SIMPLIFIED)
app.post("/api/invoices", protect, async (req, res) => {
  try {
    const { items, todaysRate, customerName, customerPhone, paymentMode } = req.body;

    let grandTotal = 0;
    const processedItems = [];

    // Process items - No Transactions, No Strict Stock Checks
    if (items && Array.isArray(items)) {
      for (const item of items) {
        // Find product to get details
        const product = await Product.findById(item._id);

        if (product) {
          // Calculate amount
          const amount = product.grossWeight * todaysRate;
          grandTotal += amount;

          processedItems.push({
            productId: product._id,
            name: product.name,
            qrCode: product.qrCode,
            weight: product.grossWeight,
            rate: todaysRate,
            amount: parseFloat(amount.toFixed(2))
          });

          // Simple Stock Update (Allows negative stock)
          await Product.updateOne(
            { _id: product._id },
            { $inc: { currentStock: -1 } }
          );
        }
      }
    }

    // Invoice Number
    const invoiceNumber = `INV-${Date.now()}`;

    // Create Invoice Directly
    const invoice = await Invoice.create({
      adminId: req.user._id,
      invoiceNumber,
      customer: {
        name: customerName || "Walk-in",
        phone: customerPhone || ""
      },
      items: processedItems,
      todaysRate,
      subTotal: grandTotal,
      grandTotal: parseFloat(grandTotal.toFixed(2)),
      paymentMode: paymentMode || 'CASH'
    });

    // Notify Real-time
    io.to(req.user._id.toString()).emit("INVOICE_CREATED", invoice);
    
    // Respond
    res.status(201).json(invoice);

  } catch (err) {
    console.error("Invoice Error:", err);
    res.status(500).json({ error: "Failed to create invoice" });
  }
});


app.get("/api/invoices", protect, async (req, res) => {
  try {
    const { page = 1, limit = 20, startDate, endDate } = req.query;
    const query = { adminId: req.user._id };

    if (startDate && endDate) {
      query.createdAt = { $gte: new Date(startDate), $lte: new Date(endDate) };
    }

    const invoices = await Invoice.find(query)
      .sort({ createdAt: -1 })
      .limit(Number(limit))
      .skip((Number(page) - 1) * Number(limit))
      .lean();

    const count = await Invoice.countDocuments(query);
    res.json({ invoices, totalPages: Math.ceil(count / limit) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4. Analytics/Dashboard Route
app.get("/api/dashboard/stats", protect, async (req, res) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Simple aggregations
    const [dailySales, lowStock, totalProducts] = await Promise.all([
      Invoice.aggregate([
        { $match: { adminId: req.user._id, createdAt: { $gte: today } } },
        { $group: { _id: null, total: { $sum: "$grandTotal" }, count: { $sum: 1 } } }
      ]),
      Product.countDocuments({ adminId: req.user._id, currentStock: { $lte: 5 }, isDeleted: false }),
      Product.countDocuments({ adminId: req.user._id, isDeleted: false })
    ]);

    res.json({
      todaysRevenue: dailySales[0]?.total || 0,
      todaysInvoices: dailySales[0]?.count || 0,
      lowStockCount: lowStock,
      totalProducts
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- SOCKET.IO HANDLERS ---
io.on("connection", (socket) => {
  // Simple Room Joining
  socket.on("JOIN_DASHBOARD", (token) => {
    try {
      if (!token) return;
      const decoded = jwt.verify(token, JWT_SECRET);
      socket.join(decoded.id);
    } catch (e) {
      // invalid token, just ignore
    }
  });

  socket.on("disconnect", () => {});
});

// --- SERVER START ---
mongoose.connect(MONGO_URI)
  .then(() => {
    console.log("✅ MongoDB Connected (Simplified Mode)");
    server.listen(PORT, () => console.log(`🚀 POS Server running on port ${PORT}`));
  })
  .catch(err => console.error("❌ DB Connection Error:", err));