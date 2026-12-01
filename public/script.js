// === STATE VARIABLES ===
const cart = [];
let currentUser = null;
let activeTrackingInterval = null;
let currentTrackingOrderId = null;

// === DOM ELEMENTS ===
const cartItemsContainer = document.getElementById("cart-items");
const cartTotalElement = document.getElementById("cart-total");
const openCheckoutBtn = document.getElementById("open-checkout-btn");
const authNavItem = document.getElementById("auth-nav-item");
const historyNavLink = document.getElementById("history-nav-link");

// === INITIALIZATION ===
document.addEventListener("DOMContentLoaded", () => {
  checkAuthStatus();
  setupEventListeners();
});

// === EVENT LISTENERS ===
function setupEventListeners() {
  // Add to cart buttons
  document.querySelectorAll(".add-cart-btn").forEach(button => {
    button.addEventListener("click", () => {
      const name = button.dataset.name;
      const price = parseInt(button.dataset.price);
      addToCart(name, price);
    });
  });

  // Open checkout modal
  openCheckoutBtn.addEventListener("click", () => {
    if (!currentUser) {
      alert("Please login or signup to place an online delivery order.");
      window.location.href = "auth/login.html";
      return;
    }

    if (cart.length === 0) {
      alert("Your cart is empty! Add some delicious meals before ordering.");
      return;
    }

    openCheckoutModal();
  });

  // Handle checkout form submit
  const checkoutForm = document.getElementById("checkout-form");
  if (checkoutForm) {
    checkoutForm.addEventListener("submit", handleCheckoutSubmit);
  }

  // Handle Cancel Order button
  const cancelOrderBtn = document.getElementById("cancel-order-btn");
  if (cancelOrderBtn) {
    cancelOrderBtn.addEventListener("click", handleCancelOrder);
  }

  // Handle Order History navigation link
  if (historyNavLink) {
    historyNavLink.addEventListener("click", (e) => {
      e.preventDefault();
      openHistoryModal();
    });
  }
}

// === AUTHENTICATION STATUS CHECK ===
async function checkAuthStatus() {
  try {
    const response = await fetch("/api/auth/me");
    const data = await response.json();

    if (data.loggedIn) {
      currentUser = data.user;
      localStorage.setItem("tb_user", JSON.stringify(currentUser));
      updateNavbar(true);
    } else {
      currentUser = null;
      localStorage.removeItem("tb_user");
      updateNavbar(false);
    }
  } catch (err) {
    console.error("Auth status check error:", err);
    updateNavbar(false);
  }
}

function updateNavbar(isLoggedIn) {
  if (isLoggedIn && currentUser) {
    // Show welcome greeting and logout link
    authNavItem.className = "user-welcome";
    authNavItem.innerHTML = `
      Welcome, <span>${currentUser.name}</span> | 
      <a href="#" id="logout-btn" style="color: #ff9500; font-weight: 600; margin-left: 10px;">Logout</a>
    `;
    
    // Show history nav link
    if (historyNavLink) historyNavLink.style.display = "block";

    // Set up logout button handler
    const logoutBtn = document.getElementById("logout-btn");
    if (logoutBtn) {
      logoutBtn.addEventListener("click", (e) => {
        e.preventDefault();
        logoutUser();
      });
    }
  } else {
    // Show login option
    authNavItem.className = "";
    authNavItem.innerHTML = `<a href="auth/login.html" id="auth-link">Login</a>`;
    
    // Hide history nav link
    if (historyNavLink) historyNavLink.style.display = "none";
  }
}

async function logoutUser() {
  try {
    const response = await fetch("/api/auth/logout", { method: "POST" });
    if (response.ok) {
      alert("Logged out successfully.");
      localStorage.removeItem("tb_user");
      currentUser = null;
      window.location.reload();
    }
  } catch (err) {
    console.error("Logout failed:", err);
  }
}

// === CART FUNCTIONS ===
function addToCart(name, price) {
  cart.push({ name, price });
  updateCartUI();
  
  // Highlight cart widget visual feedback
  const cartContainer = document.getElementById("cart");
  cartContainer.style.transform = "scale(1.03)";
  setTimeout(() => {
    cartContainer.style.transform = "scale(1)";
  }, 200);
}

function removeItem(index) {
  cart.splice(index, 1);
  updateCartUI();
}

function updateCartUI() {
  cartItemsContainer.innerHTML = "";
  let total = 0;

  if (cart.length === 0) {
    cartItemsContainer.innerHTML = `<p style="justify-content: center; color: #888; border: none;">Your cart is empty.</p>`;
  } else {
    cart.forEach((item, index) => {
      total += item.price;
      const p = document.createElement("p");
      p.innerHTML = `
        ${item.name} 
        <span>₹${item.price} 
        <button class="remove-btn" onclick="removeItem(${index})">✖</button></span>
      `;
      cartItemsContainer.appendChild(p);
    });
  }

  cartTotalElement.textContent = `Total: ₹${total}`;
}

// === MODAL CONTROL HELPERS ===
function openModal(modalId) {
  document.getElementById(modalId).style.display = "flex";
}

function closeModal(modalId) {
  document.getElementById(modalId).style.display = "none";
  
  // Clean up status polling intervals if closing tracker
  if (modalId === "tracker-modal") {
    stopTrackingStatusPolling();
  }
}

// Make closeModal accessible globally for onclick attributes
window.closeModal = closeModal;

// === CHECKOUT MODAL FLOW ===
function openCheckoutModal() {
  // Populate summary
  const summaryItems = document.getElementById("checkout-summary-items");
  const summaryTotal = document.getElementById("checkout-summary-total");
  
  summaryItems.innerHTML = "";
  let total = 0;
  
  cart.forEach(item => {
    total += item.price;
    const p = document.createElement("p");
    p.innerHTML = `<span>${item.name}</span> <span>₹${item.price}</span>`;
    summaryItems.appendChild(p);
  });

  summaryTotal.textContent = `Total: ₹${total}`;
  
  openModal("checkout-modal");
}

async function handleCheckoutSubmit(e) {
  e.preventDefault();

  const phone = document.getElementById("checkout-phone").value.trim();
  const address = document.getElementById("checkout-address").value.trim();
  const paymentMethod = document.querySelector('input[name="payment"]:checked').value;

  const total = cart.reduce((sum, item) => sum + item.price, 0);

  const orderData = {
    items: cart,
    total,
    address,
    phone,
    paymentMethod
  };

  try {
    const response = await fetch("/api/orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(orderData)
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Order placement failed.");
    }

    // Success flow
    alert("Delicious meals ordered successfully!");
    
    // Clear cart
    cart.length = 0;
    updateCartUI();

    // Close checkout modal & open order tracker
    closeModal("checkout-modal");
    
    // Reset checkout form
    document.getElementById("checkout-form").reset();
    
    // Track order
    startOrderTracking(data.order.id);

  } catch (err) {
    alert(err.message);
  }
}

// === LIVE ORDER TRACKER FLOW ===
function startOrderTracking(orderId) {
  currentTrackingOrderId = orderId;
  openModal("tracker-modal");
  
  // Instantly poll once
  pollOrderStatus();

  // Setup interval to poll order status every 4 seconds
  stopTrackingStatusPolling(); // Clear any existing
  activeTrackingInterval = setInterval(pollOrderStatus, 4000);
}

async function pollOrderStatus() {
  if (!currentTrackingOrderId) return;

  try {
    const response = await fetch(`/api/orders/${currentTrackingOrderId}`);
    if (!response.ok) {
      throw new Error("Unable to fetch order status.");
    }

    const order = await response.json();
    updateTrackerUI(order);

  } catch (err) {
    console.error("Polling order status error:", err);
  }
}

function stopTrackingStatusPolling() {
  if (activeTrackingInterval) {
    clearInterval(activeTrackingInterval);
    activeTrackingInterval = null;
  }
}

function updateTrackerUI(order) {
  document.getElementById("tracker-order-id").textContent = order.id;
  document.getElementById("tracker-eta").textContent = order.eta;

  // Render items list in tracker modal
  const itemsList = document.getElementById("tracker-items-list");
  itemsList.innerHTML = "";
  order.items.forEach(item => {
    const li = document.createElement("li");
    li.innerHTML = `<span>${item.name}</span> <span>₹${item.price}</span>`;
    itemsList.appendChild(li);
  });
  
  document.getElementById("tracker-total-amount").textContent = `Total: ₹${order.total}`;

  // Reset stepper classes
  const steps = ["Placed", "Preparing", "Out-for-Delivery", "Delivered"];
  steps.forEach(step => {
    const el = document.getElementById(`step-${step}`);
    if (el) el.className = "stepper-item";
  });

  // Calculate active and completed steps
  const currentStatus = order.status; // Placed, Preparing, Out for Delivery, Delivered, Cancelled
  const cancelBtn = document.getElementById("cancel-order-btn");

  if (currentStatus === "Cancelled") {
    // If order was cancelled
    steps.forEach(step => {
      const el = document.getElementById(`step-${step}`);
      if (el) el.classList.add("disabled");
    });
    
    document.getElementById("tracker-eta").innerHTML = `<span style="color: #e63946; font-weight:bold;">Cancelled</span>`;
    if (cancelBtn) {
      cancelBtn.disabled = true;
      cancelBtn.textContent = "Cancelled";
    }
    stopTrackingStatusPolling();
    return;
  }

  // Enable cancel button only if status is Placed
  if (cancelBtn) {
    if (currentStatus === "Placed") {
      cancelBtn.disabled = false;
      cancelBtn.textContent = "Cancel Order";
    } else {
      cancelBtn.disabled = true;
      cancelBtn.textContent = "Cannot Cancel";
    }
  }

  // Update classes depending on active state
  if (currentStatus === "Placed") {
    document.getElementById("step-Placed").classList.add("active");
  } else if (currentStatus === "Preparing") {
    document.getElementById("step-Placed").classList.add("completed");
    document.getElementById("step-Preparing").classList.add("active");
  } else if (currentStatus === "Out for Delivery") {
    document.getElementById("step-Placed").classList.add("completed");
    document.getElementById("step-Preparing").classList.add("completed");
    document.getElementById("step-Out-for-Delivery").classList.add("active");
  } else if (currentStatus === "Delivered") {
    document.getElementById("step-Placed").classList.add("completed");
    document.getElementById("step-Preparing").classList.add("completed");
    document.getElementById("step-Out-for-Delivery").classList.add("completed");
    document.getElementById("step-Delivered").classList.add("completed");
    
    // Order delivered, stop polling status updates
    stopTrackingStatusPolling();
  }
}

async function handleCancelOrder() {
  if (!currentTrackingOrderId) return;

  const confirmCancel = confirm("Are you sure you want to cancel this order? This action cannot be undone.");
  if (!confirmCancel) return;

  try {
    const response = await fetch(`/api/orders/${currentTrackingOrderId}/cancel`, {
      method: "POST"
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || "Failed to cancel order.");
    }

    alert(data.message);
    // Repoll status immediately to update UI
    pollOrderStatus();

  } catch (err) {
    alert(err.message);
  }
}

// === ORDER HISTORY HISTORY FLOW ===
async function openHistoryModal() {
  const container = document.getElementById("history-list-container");
  container.innerHTML = `<p style="text-align: center; color: #888; padding: 20px 0;">Loading orders...</p>`;
  
  openModal("history-modal");

  try {
    const response = await fetch("/api/orders");
    if (!response.ok) {
      throw new Error("Unable to fetch order history.");
    }

    const orders = await response.json();
    renderHistoryList(orders);

  } catch (err) {
    container.innerHTML = `<p style="text-align: center; color: #e63946; padding: 20px 0;">${err.message}</p>`;
  }
}

function renderHistoryList(orders) {
  const container = document.getElementById("history-list-container");
  container.innerHTML = "";

  if (orders.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <p>You haven't placed any online delivery orders yet.</p>
        <a href="#menu" onclick="closeModal('history-modal')" style="color: #ff9500; font-weight: 600; text-decoration: none; margin-top: 10px; display: inline-block;">Order delicious food now!</a>
      </div>
    `;
    return;
  }

  orders.forEach(order => {
    const dateStr = new Date(order.createdAt).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });

    const itemsSummary = order.items.map(item => item.name).join(", ");
    
    // Status formatting for css class mapping
    const statusClassMap = order.status.replace(/ /g, "-");

    const itemDiv = document.createElement("div");
    itemDiv.className = "history-item";
    itemDiv.innerHTML = `
      <div class="history-item-header">
        <div>
          <span class="history-item-id">ID: ${order.id}</span>
          <span style="margin: 0 8px; color: #ddd;">|</span>
          <span>${dateStr}</span>
        </div>
        <span class="history-item-status status-${statusClassMap}">${order.status}</span>
      </div>
      <div class="history-item-details">
        <div>
          <p class="history-item-items" title="${itemsSummary}">${truncateText(itemsSummary, 50)}</p>
          <p class="history-item-total">Total: ₹${order.total}</p>
        </div>
        ${order.status !== "Cancelled" && order.status !== "Delivered" ? 
          `<button class="track-btn" onclick="viewActiveOrder('${order.id}')">Track</button>` : 
          `<button class="track-btn" onclick="viewActiveOrder('${order.id}')">View Details</button>`
        }
      </div>
    `;
    container.appendChild(itemDiv);
  });
}

function viewActiveOrder(orderId) {
  // Close history modal first
  closeModal("history-modal");
  // Open tracker modal
  startOrderTracking(orderId);
}

// Helper: Make viewActiveOrder available globally
window.viewActiveOrder = viewActiveOrder;

function truncateText(str, n) {
  return str.length > n ? str.substr(0, n - 1) + "..." : str;
}
