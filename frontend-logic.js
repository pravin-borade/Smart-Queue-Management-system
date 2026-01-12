/**
 * SmartQ Frontend Logic – FINAL VERIFIED VERSION
 */

/* =======================
   1. FIREBASE IMPORTS
   ======================= */
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { 
    getFirestore, collection, doc, addDoc, updateDoc, deleteDoc, 
    getDocs, getDoc, onSnapshot, query, where, orderBy, limit, serverTimestamp // <--- ADD THIS
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { 
    getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword, onAuthStateChanged, signOut 
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

/* =======================
   2. CONFIGURATION
   ======================= */
const firebaseConfig = {
  apiKey: "AIzaSyCwLXoyXsMrsyMxn6JzDKIcAuJOfOVm3ao",
  authDomain: "smart-queue-management-s-53be9.firebaseapp.com",
  projectId: "smart-queue-management-s-53be9",
  storageBucket: "smart-queue-management-s-53be9.appspot.com",
  messagingSenderId: "853633480132",
  appId: "1:853633480132:web:64281eb8759a849eb2e091"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

/* =======================
   3. GLOBAL HELPERS (For HTML onclick attributes)
   ======================= */

// ADMIN: Open Edit Modal
window.prepareEdit = function(id, name, email, counter) {
    const modal = document.getElementById("operatorModal");
    if (!modal) return;

    document.getElementById("modalTitle").innerText = "Edit Operator";
    document.getElementById("opId").value = id;
    
    document.getElementById("opName").value = name;
    document.getElementById("opEmail").value = email;
    document.getElementById("opCounter").value = counter;
    
    const passGroup = document.getElementById("passGroup");
    if(passGroup) passGroup.style.display = "none";

    modal.style.display = "block";
};

// ADMIN: Delete Operator
window.deleteOperator = async function(id) {
    if(confirm("Permanently delete this operator?")) {
        try {
            await deleteDoc(doc(db, "operators", id));
        } catch(err) {
            alert("Error deleting: " + err.message);
        }
    }
};

// ADMIN: Live Monitor Function
window.startMonitoring = function(name, counterNum) {
    const modal = document.getElementById("monitorModal");
    const nameDisplay = document.getElementById("monitor-operator-name");
    const currentToken = document.getElementById("monitor-current-token");
    const currentService = document.getElementById("monitor-current-service");
    const table = document.getElementById("monitor-table-body");

    if(!modal) { alert("Monitor Modal HTML is missing!"); return; }

    nameDisplay.innerText = `${name} (Counter ${counterNum})`;
    modal.style.display = "block";

    // 1. Listen to "Now Serving"
    const qServing = query(
        collection(db, "tokens"),
        where("counterNumber", "==", String(counterNum)),
        where("status", "==", "serving"),
        limit(1)
    );

    window.monitorUnsubServing = onSnapshot(qServing, (snap) => {
        if (!snap.empty) {
            const data = snap.docs[0].data();
            currentToken.innerText = data.tokenNumber;
            currentService.innerText = data.service;
        } else {
            currentToken.innerText = "--";
            currentService.innerText = "Idle";
        }
    });

    // 2. Listen to "Waiting Queue"
    const qQueue = query(
        collection(db, "tokens"),
        where("counterNumber", "==", String(counterNum)),
        where("status", "==", "waiting"),
        orderBy("createdAt", "asc")
    );

    window.monitorUnsubQueue = onSnapshot(qQueue, (snap) => {
        table.innerHTML = "";
        if (snap.empty) {
            table.innerHTML = "<tr><td colspan='3' style='text-align:center; padding:15px; color:#94a3b8;'>Queue Empty</td></tr>";
            return;
        }
        snap.forEach(d => {
            const t = d.data();
            table.innerHTML += `
                <tr style="border-bottom:1px solid #f1f5f9;">
                    <td style="padding:10px; color:#0284c7; font-weight:bold;">${t.tokenNumber}</td>
                    <td style="padding:10px;">${t.customerName}</td>
                    <td style="padding:10px; font-size:0.85em; color:#64748b;">${t.service}</td>
                </tr>
            `;
        });
    });
};

/* =======================
   4. LOGIN LOGIC
   ======================= */
const loginForm = document.getElementById("loginForm");
if (loginForm) {
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const role = document.getElementById("role").value;
    const email = document.getElementById("email").value;
    const password = document.getElementById("password").value;

    try {
        await signInWithEmailAndPassword(auth, email, password);

        if (role === "admin") {
            const q = query(collection(db, "admins"), where("email", "==", email));
            const snap = await getDocs(q);
            if (snap.empty) { alert("Not an Admin!"); return; }
            localStorage.setItem("staffName", snap.docs[0].data().name);
            window.location.href = "admin-dashboard.html";
        }

        if (role === "operator") {
            const q = query(collection(db, "operators"), where("email", "==", email));
            const snap = await getDocs(q);
            if (snap.empty) { alert("Not an Operator!"); return; }
            
            // Save crucial info for dashboard
            localStorage.setItem("operatorDocId", snap.docs[0].id);
            localStorage.setItem("operatorCounter", snap.docs[0].data().counterNumber); 
            
            window.location.href = "operator-dashboard.html";
        }
    } catch (err) {
        alert("Login Error: " + err.message);
    }
  });
}

/* =======================
   5. OPERATOR DASHBOARD LOGIC
   ======================= */
if (window.location.pathname.includes("operator-dashboard.html")) {
    
    onAuthStateChanged(auth, async (user) => {
        if (!user) {
            window.location.href = "index.html"; 
            return;
        }

        const operatorDocId = localStorage.getItem("operatorDocId");
        
        /* ===============================================================
   UPDATE THIS SECTION IN frontend-logic.js (Line ~145)
   =============================================================== */

if (operatorDocId) {
    const opSnap = await getDoc(doc(db, "operators", operatorDocId));
    if (opSnap.exists()) {
        const opData = opSnap.data();
        
        // UI Updates
        document.getElementById("operator-name").innerText = opData.name;
        document.getElementById("counter-number").innerText = opData.counterNumber;
        document.getElementById("operator-status").innerHTML = `<span style="color:#22c55e;">● Online</span>`;

        // ------------------------------------------------------
        // ✅ NEW: HEARTBEAT SYSTEM (Copy this block)
        // ------------------------------------------------------
        
        // 1. Immediately set status to online
        await updateDoc(doc(db, "operators", operatorDocId), { 
            status: "online",
            lastSeen: serverTimestamp() 
        });

        // 2. Send a "Pulse" every 5 seconds
        setInterval(async () => {
            try {
                await updateDoc(doc(db, "operators", operatorDocId), {
                    status: "online",
                    lastSeen: serverTimestamp()
                });
                console.log("Heartbeat sent");
            } catch (err) {
                console.log("Heartbeat failed (tab might be closed)");
            }
        }, 5000);

        // 3. Set offline if they try to close the tab
        window.addEventListener('beforeunload', () => {
             updateDoc(doc(db, "operators", operatorDocId), { status: "offline" });
        });
        // ------------------------------------------------------

        // Start Queue Listener
        startQueueListener(String(opData.counterNumber));
    }
}
    });

    // LOGOUT LOGIC
    const logoutLink = document.querySelector('.side-nav a[href="index.html"]');
    if (logoutLink) {
        logoutLink.addEventListener('click', async (e) => {
            e.preventDefault();
            const operatorDocId = localStorage.getItem("operatorDocId");
            if (operatorDocId) {
                // Set offline before signing out
                await updateDoc(doc(db, "operators", operatorDocId), { status: "offline" });
            }
            await signOut(auth);
            window.location.href = "index.html";
        });
    }

    function startQueueListener(counterNum) {
        const tableBody = document.getElementById("waiting-table-body");
        const currentTokenDisplay = document.getElementById("current-token");
        const currentServiceDisplay = document.getElementById("current-service");

        // 1. LISTEN TO QUEUE
        const q = query(
            collection(db, "tokens"), 
            where("counterNumber", "==", counterNum), 
            where("status", "==", "waiting"),
            orderBy("createdAt", "asc")
        );

        onSnapshot(q, (snapshot) => {
            if (!tableBody) return;
            tableBody.innerHTML = "";
            
            if (snapshot.empty) {
                tableBody.innerHTML = "<tr><td colspan='4' style='text-align:center; padding: 20px; color: #64748b;'>No customers waiting</td></tr>";
                return;
            }

            snapshot.forEach((docSnap) => {
                const token = docSnap.data();
                const row = `
                    <tr>
                        <td style="font-weight:bold; color:#0284c7;">${token.tokenNumber}</td>
                        <td>${token.customerName}</td>
                        <td>${token.service}</td>
                        <td><span style="background:#dbeafe; color:#1e40af; padding:4px 8px; border-radius:4px; font-size:0.85em;">Waiting</span></td>
                    </tr>
                `;
                tableBody.innerHTML += row;
            });
        }, (error) => {
            if (error.message.includes("indexes")) alert("INDEX MISSING! Check Console.");
        });

        // 2. CALL NEXT BUTTON
        const callBtn = document.getElementById("btn-call-next");
        if (callBtn) {
            const newBtn = callBtn.cloneNode(true);
            callBtn.parentNode.replaceChild(newBtn, callBtn);

            newBtn.addEventListener("click", async () => {
                try {
                    const qNext = query(
                        collection(db, "tokens"),
                        where("counterNumber", "==", counterNum),
                        where("status", "==", "waiting"),
                        orderBy("createdAt", "asc"),
                        limit(1)
                    );

                    const nextSnap = await getDocs(qNext);
                    if (!nextSnap.empty) {
                        const tokenDoc = nextSnap.docs[0];
                        const tokenData = tokenDoc.data();

                        if(currentTokenDisplay) currentTokenDisplay.innerText = tokenData.tokenNumber;
                        if(currentServiceDisplay) currentServiceDisplay.innerText = tokenData.service;

                        await updateDoc(doc(db, "tokens", tokenDoc.id), {
                            status: "serving",
                            calledAt: new Date()
                        });
                    } else {
                        alert("Queue is empty!");
                    }
                } catch (err) { alert("Error: " + err.message); }
            });
        }

        // 3. MARK COMPLETED (Deletes Doc)
        const completeBtn = document.getElementById("btn-complete");
        if (completeBtn) {
            const newCompBtn = completeBtn.cloneNode(true);
            completeBtn.parentNode.replaceChild(newCompBtn, completeBtn);

            newCompBtn.addEventListener("click", async () => {
                const qServing = query(
                    collection(db, "tokens"),
                    where("counterNumber", "==", counterNum),
                    where("status", "==", "serving"),
                    limit(1)
                );
                const servingSnap = await getDocs(qServing);
                if (servingSnap.empty) { alert("Not serving anyone."); return; }

                if (confirm("Mark COMPLETED and remove from queue?")) {
                    await deleteDoc(doc(db, "tokens", servingSnap.docs[0].id));
                    if(currentTokenDisplay) currentTokenDisplay.innerText = "--";
                    if(currentServiceDisplay) currentServiceDisplay.innerText = "--";
                }
            });
        }
        
        // 4. NO SHOW (Deletes Doc)
        const noShowBtn = document.getElementById("btn-noshow");
        if (noShowBtn) {
            const newNoShow = noShowBtn.cloneNode(true);
            noShowBtn.parentNode.replaceChild(newNoShow, noShowBtn);

            newNoShow.addEventListener("click", async () => {
                const qServing = query(
                    collection(db, "tokens"),
                    where("counterNumber", "==", counterNum),
                    where("status", "==", "serving"),
                    limit(1)
                );
                const servingSnap = await getDocs(qServing);
                if (servingSnap.empty) { alert("No active token."); return; }

                if (confirm("Mark NO SHOW and remove?")) {
                    await deleteDoc(doc(db, "tokens", servingSnap.docs[0].id));
                    if(currentTokenDisplay) currentTokenDisplay.innerText = "--";
                    if(currentServiceDisplay) currentServiceDisplay.innerText = "--";
                }
            });
        }
    }
}

/* =======================
   6. ADMIN DASHBOARD LOGIC
   ======================= */
/* =======================
   6. ADMIN DASHBOARD LOGIC (Fixed Name Display)
   ======================= */
/* =======================
   6. ADMIN DASHBOARD LOGIC (With Authentication Fix)
   ======================= */
if (window.location.pathname.includes("admin-dashboard.html")) {
    
    // 1. DISPLAY ADMIN NAME
    const adminName = localStorage.getItem("staffName");
    if (adminName) {
        const nameEl = document.getElementById("display-admin-name");
        if (nameEl) nameEl.innerText = adminName;
    }

    const tableBody = document.getElementById("staff-table-body");
    
    // 2. LISTEN TO OPERATORS
    if (tableBody) {
        onSnapshot(collection(db, "operators"), (snap) => {
            tableBody.innerHTML = "";
            snap.forEach((d) => {
                const op = d.data();
                const isOnline = op.status === 'online';
                
                tableBody.innerHTML += `
                    <tr>
                        <td style="font-weight:bold;">${op.counterNumber}</td>
                        <td>${op.name}</td>
                        <td>
                            <span style="color:${isOnline ? '#22c55e' : '#64748b'}; font-weight:bold;">
                                ● ${op.status || 'offline'}
                            </span>
                        </td>
                        <td>
                             <button onclick="startMonitoring('${op.name}', '${op.counterNumber}')" 
                                style="cursor:pointer; background:#e0f2fe; color:#0284c7; border:none; padding:4px 8px; border-radius:4px; margin-right:5px;">
                                👁️ Monitor
                             </button>
                             <button onclick="prepareEdit('${d.id}', '${op.name}', '${op.email}', '${op.counterNumber}')"
                                style="cursor:pointer; background:#f1f5f9; color:#334155; border:none; padding:4px 8px; border-radius:4px;">
                                ✏️ Edit
                             </button>
                             <button onclick="deleteOperator('${d.id}')" 
                                style="cursor:pointer; background:#fee2e2; color:#dc2626; border:none; padding:4px 8px; border-radius:4px; margin-left:5px;">
                                🗑️
                             </button>
                        </td>
                    </tr>`;
            });
        });
    }

    // 3. CLOSE MONITOR
    const closeMonitorBtn = document.getElementById("closeMonitor");
    if (closeMonitorBtn) {
        closeMonitorBtn.addEventListener("click", () => {
            document.getElementById("monitorModal").style.display = "none";
            if (window.monitorUnsubServing) window.monitorUnsubServing();
            if (window.monitorUnsubQueue) window.monitorUnsubQueue();
        });
    }

    // 4. ADD / EDIT OPERATOR MODAL
    const openBtn = document.getElementById("openModalBtn");
    const closeBtn = document.getElementById("closeModal");
    const opForm = document.getElementById("operatorForm");

    if (openBtn) openBtn.addEventListener("click", () => {
        document.getElementById("operatorForm").reset();
        document.getElementById("opId").value = ""; 
        document.getElementById("modalTitle").innerText = "Add New Operator";
        document.getElementById("passGroup").style.display = "block"; 
        document.getElementById("operatorModal").style.display = "block";
    });

    if (closeBtn) closeBtn.addEventListener("click", () => {
        document.getElementById("operatorModal").style.display = "none";
    });

    // 🔴 THE FIXED SUBMIT LOGIC 🔴
    if (opForm) opForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        
        // Get values
        const id = document.getElementById("opId").value;
        const name = document.getElementById("opName").value;
        const email = document.getElementById("opEmail").value;
        const counter = document.getElementById("opCounter").value;
        const password = document.getElementById("opPass").value; // Only needed for new users

        try {
            if (id) {
                // CASE 1: EDITING EXISTING OPERATOR
                // We only update Firestore. We do NOT change Auth email/pass here (requires complex re-auth)
                await updateDoc(doc(db, "operators", id), { 
                    name, 
                    email, 
                    counterNumber: counter 
                });
                alert("Operator updated successfully!");
            } else {
                // CASE 2: CREATING NEW OPERATOR
                if (password.length < 6) {
                    alert("Password must be at least 6 characters.");
                    return;
                }

                // A. Initialize a "Secondary" App to create user without logging Admin out
                const secondaryApp = initializeApp(firebaseConfig, "Secondary");
                const secondaryAuth = getAuth(secondaryApp);

                // B. Create User in Authentication
                await createUserWithEmailAndPassword(secondaryAuth, email, password);

                // C. Create User in Firestore (using the MAIN app's db)
                await addDoc(collection(db, "operators"), {
                    name, 
                    email, 
                    counterNumber: counter, 
                    role: "operator", 
                    status: "offline", 
                    createdAt: new Date()
                });

                // D. Logout the secondary user immediately so it doesn't interfere
                await signOut(secondaryAuth);
                
                alert("New Operator Created & Registered in Auth System!");
            }

            document.getElementById("operatorModal").style.display = "none";
            opForm.reset();

        } catch(err) {
            console.error(err);
            if (err.code === 'auth/email-already-in-use') {
                alert("Error: This email is already registered.");
            } else {
                alert("Error: " + err.message);
            }
        }
    });
}