const express = require('express');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const cookieParser = require('cookie-parser');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser('tastybites_secret_key_12345'));

// Serve static files
app.use(express.static(path.join(__dirname, 'public')));

// Database Setup
const DB_DIR = path.join(__dirname, 'database');
const USERS_FILE = path.join(DB_DIR, 'users.json');
const ORDERS_FILE = path.join(DB_DIR, 'orders.json');

// Helper to ensure database files exist
function initDatabase() {
  if (!fs.existsSync(DB_DIR)) {
    fs.mkdirSync(DB_DIR);
  }
  if (!fs.existsSync(USERS_FILE)) {
    fs.writeFileSync(USERS_FILE, JSON.stringify([]));
  }
  if (!fs.existsSync(ORDERS_FILE)) {
    fs.writeFileSync(ORDERS_FILE, JSON.stringify([]));
  }
}

initDatabase();

// Database Reading/Writing Helpers
function readUsers() {
  try {
    const data = fs.readFileSync(USERS_FILE, 'utf8');
    return JSON.parse(data);
  } catch (err) {
    return [];
  }
}

function writeUsers(users) {
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
}

function readOrders() {
  try {
    const data = fs.readFileSync(ORDERS_FILE, 'utf8');
    return JSON.parse(data);
  } catch (err) {
    return [];
  }
}

function writeOrders(orders) {
  fs.writeFileSync(ORDERS_FILE, JSON.stringify(orders, null, 2));
}

// Session store in-memory (map token -> userEmail)
const activeSessions = new Map();

// Authentication Middleware
function authenticateUser(req, res, next) {
  const token = req.cookies.session_token;
  if (!token || !activeSessions.has(token)) {
    return res.status(401).json({ error: 'Unauthorized. Please login first.' });
  }
  
  const email = activeSessions.get(token);
  const users = readUsers();
  const user = users.find(u => u.email === email);
  
  if (!user) {
    return res.status(401).json({ error: 'User session invalid.' });
  }
  
  req.user = { id: user.id, name: user.name, email: user.email };
  next();
}

// === AUTHENTICATION ENDPOINTS ===

// Signup Endpoint
app.post('/api/auth/signup', async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ error: 'All fields (name, email, password) are required.' });
    }

    const users = readUsers();
    
    // Check if user already exists
    if (users.some(u => u.email.toLowerCase() === email.toLowerCase())) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser = {
      id: 'usr_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
      name,
      email: email.toLowerCase(),
      password: hashedPassword,
      createdAt: new Date().toISOString()
    };

    users.push(newUser);
    writeUsers(users);

    res.status(201).json({ message: 'Account created successfully! Please log in.' });
  } catch (err) {
    console.error('Signup error:', err);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Login Endpoint
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const users = readUsers();
    const user = users.find(u => u.email.toLowerCase() === email.toLowerCase());

    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    // Compare passwords
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    // Generate token
    const token = 'tok_' + Math.random().toString(36).substr(2, 10) + Date.now().toString(36);
    activeSessions.set(token, user.email);

    // Set cookie
    res.cookie('session_token', token, {
      httpOnly: true,
      maxAge: 24 * 60 * 60 * 1000 // 1 day
    });

    res.json({
      message: 'Login successful',
      user: { id: user.id, name: user.name, email: user.email }
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Logout Endpoint
app.post('/api/auth/logout', (req, res) => {
  const token = req.cookies.session_token;
  if (token) {
    activeSessions.delete(token);
  }
  res.clearCookie('session_token');
  res.json({ message: 'Logged out successfully' });
});

// Get Current User Endpoint
app.get('/api/auth/me', (req, res) => {
  const token = req.cookies.session_token;
  if (!token || !activeSessions.has(token)) {
    return res.json({ loggedIn: false });
  }
  
  const email = activeSessions.get(token);
  const users = readUsers();
  const user = users.find(u => u.email === email);
  
  if (!user) {
    return res.json({ loggedIn: false });
  }

  res.json({
    loggedIn: true,
    user: { id: user.id, name: user.name, email: user.email }
  });
});


// === ORDER MANAGEMENT ENDPOINTS ===

// Place Order Endpoint
app.post('/api/orders', authenticateUser, (req, res) => {
  try {
    const { items, total, address, phone, paymentMethod } = req.body;

    if (!items || !items.length || !total || !address || !phone || !paymentMethod) {
      return res.status(400).json({ error: 'Missing required checkout information.' });
    }

    const orders = readOrders();
    const orderId = 'tb_' + Math.random().toString(36).substr(2, 4).toUpperCase() + Date.now().toString().substr(-5);

    const newOrder = {
      id: orderId,
      userId: req.user.id,
      userEmail: req.user.email,
      userName: req.user.name,
      items,
      total,
      address,
      phone,
      paymentMethod,
      status: 'Placed', // Placed -> Preparing -> Out for Delivery -> Delivered
      eta: '30-40 mins',
      createdAt: new Date().toISOString()
    };

    orders.push(newOrder);
    writeOrders(orders);

    // Start background status simulator
    simulateOrderStatusLifecycle(orderId);

    res.status(201).json({
      message: 'Order placed successfully!',
      order: newOrder
    });
  } catch (err) {
    console.error('Order placement error:', err);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Get Order History Endpoint
app.get('/api/orders', authenticateUser, (req, res) => {
  try {
    const orders = readOrders();
    const userOrders = orders.filter(o => o.userId === req.user.id);
    
    // Sort by createdAt descending
    userOrders.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    
    res.json(userOrders);
  } catch (err) {
    console.error('Fetch orders error:', err);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Get Specific Order Status Endpoint
app.get('/api/orders/:id', authenticateUser, (req, res) => {
  try {
    const orders = readOrders();
    const order = orders.find(o => o.id === req.params.id && o.userId === req.user.id);

    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    res.json(order);
  } catch (err) {
    console.error('Fetch order status error:', err);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});


// === ORDER STATUS SIMULATOR ===
// Simulates the delivery lifecycle: Placed (0s) -> Preparing (15s) -> Out for Delivery (35s) -> Delivered (55s)
function simulateOrderStatusLifecycle(orderId) {
  const steps = [
    { status: 'Preparing', delay: 15000, eta: '25 mins' },
    { status: 'Out for Delivery', delay: 35000, eta: '10 mins' },
    { status: 'Delivered', delay: 55000, eta: 'Delivered' }
  ];

  steps.forEach(step => {
    setTimeout(() => {
      const orders = readOrders();
      const orderIndex = orders.findIndex(o => o.id === orderId);
      
      if (orderIndex !== -1) {
        // If order was cancelled in the meantime, don't update it
        if (orders[orderIndex].status === 'Cancelled') return;

        orders[orderIndex].status = step.status;
        orders[orderIndex].eta = step.eta;
        
        writeOrders(orders);
        console.log(`Order ${orderId} status updated to: ${step.status}`);
      }
    }, step.delay);
  });
}

// Cancel Order Endpoint (Only allowed if status is 'Placed')
app.post('/api/orders/:id/cancel', authenticateUser, (req, res) => {
  try {
    const orders = readOrders();
    const orderIndex = orders.findIndex(o => o.id === req.params.id && o.userId === req.user.id);

    if (orderIndex === -1) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    const order = orders[orderIndex];
    if (order.status !== 'Placed') {
      return res.status(400).json({ error: 'Order cannot be cancelled after food preparation has started.' });
    }

    orders[orderIndex].status = 'Cancelled';
    orders[orderIndex].eta = 'Cancelled';
    writeOrders(orders);

    res.json({ message: 'Order cancelled successfully.', order: orders[orderIndex] });
  } catch (err) {
    console.error('Cancel order error:', err);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});


// Serve static pages for specific html routes (clean routes)
app.get('/login', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'auth', 'login.html'));
});

app.get('/signup', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'auth', 'signup.html'));
});

// Start Server
app.listen(PORT, () => {
  console.log(`==================================================`);
  console.log(`TastyBite Restaurant Server running on port ${PORT}`);
  console.log(`Local url: http://localhost:${PORT}`);
  console.log(`==================================================`);
});
