/* ==========================================================================
   REJAUL PRO — Firebase Auth & Cloud Firestore Integration (v11.6.0 ESM)
   Matches AccessControlRepository.kt, UserAnalysisRepository.kt & firestore.rules
   ========================================================================== */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  runTransaction,
  writeBatch,
  serverTimestamp,
  increment,
  Timestamp
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';

export const FIREBASE_CONFIG = {
  projectId: 'gen-lang-client-0503379938',
  apiKey: 'AIzaSyDu_7RUjghKYB_If58CUcE8i1lK2sZDlWw',
  authDomain: 'gen-lang-client-0503379938.firebaseapp.com',
  storageBucket: 'gen-lang-client-0503379938.firebasestorage.app',
  messagingSenderId: '771872067415'
};

export const FIRESTORE_DATABASE_ID = 'ai-studio-android-rejaulpr-22bd74d0-83ec-4a4d-99e7-6a2b63ba86d2';
export const ADMIN_EMAIL = 'qytewu2@gmail.com';
export const BKASH_RECEIVER_NUMBER = '01938995835';
export const BKASH_AMOUNT_BDT = 500;
export const CLIENT_VERSION = 3;

const DEVICE_ID_STORAGE_KEY = 'rejaul_pro_web_device_id';

const app = initializeApp(FIREBASE_CONFIG);
const auth = getAuth(app);
const db = getFirestore(app, FIRESTORE_DATABASE_ID);

export function getWebDeviceId() {
  try {
    let id = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (!id) {
      id = 'web-' + (crypto.randomUUID ? crypto.randomUUID() : (Date.now().toString(36) + Math.random().toString(36).slice(2, 10)));
      window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, id);
    }
    return id;
  } catch (_) {
    return 'web-session-' + Date.now().toString(36);
  }
}

export function isAdminUser(user) {
  if (!user || !user.email) return false;
  return String(user.email).trim().toLowerCase() === ADMIN_EMAIL;
}

export function normalizeBangladeshPhone(raw) {
  let digits = String(raw || '').trim().replace(/[\s\-().]/g, '');
  if (digits.startsWith('+880')) digits = '0' + digits.slice(4);
  else if (digits.startsWith('880')) digits = '0' + digits.slice(3);
  return digits;
}

export function isValidBangladeshPhone(raw) {
  const norm = normalizeBangladeshPhone(raw);
  return /^01[3-9][0-9]{8}$/.test(norm);
}

export function normalizeTrxId(raw) {
  return String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
}

export function isValidTrxId(raw) {
  const norm = normalizeTrxId(raw);
  return /^[A-Z0-9]{6,20}$/.test(norm);
}

export function tsToMillis(v) {
  if (!v) return 0;
  if (typeof v === 'number') return v;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v.seconds === 'number') return v.seconds * 1000;
  return 0;
}

export async function signInWithGmail() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const res = await signInWithPopup(auth, provider);
    return res.user;
  } catch (err) {
    const code = err?.code || '';
    const shouldRedirect =
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment' ||
      code === 'auth/cancelled-popup-request';
    if (shouldRedirect) {
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw err;
  }
}

export async function checkRedirectResult() {
  try {
    const res = await getRedirectResult(auth);
    return res?.user || null;
  } catch (err) {
    console.warn('Redirect sign-in note:', err?.message || err);
    throw err;
  }
}

export async function logoutGmail() {
  await signOut(auth);
}

export function observeAuth(callback) {
  return onAuthStateChanged(auth, callback);
}

export async function ensureUserDocument(user) {
  if (!user) return null;
  const userRef = doc(db, 'users', user.uid);
  const snap = await getDoc(userRef);
  const deviceId = getWebDeviceId();
  const safeEmail = String(user.email || '').trim().toLowerCase();
  const safeName = String(user.displayName || safeEmail.split('@')[0] || 'REJAUL TRADER').trim() || 'REJAUL TRADER';

  if (!snap.exists()) {
    const payload = {
      userId: user.uid,
      displayName: safeName,
      email: safeEmail,
      photoUrl: user.photoURL || '',
      deviceId,
      clientVersion: CLIENT_VERSION,
      isBlocked: false,
      isActivated: false,
      liveSignalCount: 0,
      screenshotSignalCount: 0,
      totalSignals: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    await setDoc(userRef, payload);
    return payload;
  } else {
    const existing = snap.data() || {};
    const updatePayload = {
      clientVersion: Math.max(CLIENT_VERSION, Number(existing.clientVersion || 0)),
      deviceId,
      updatedAt: serverTimestamp()
    };
    if (!existing.displayName && safeName) updatePayload.displayName = safeName;
    if (user.photoURL && !existing.photoUrl) updatePayload.photoUrl = user.photoURL;
    await updateDoc(userRef, updatePayload);
    return existing;
  }
}

export function observeUserProfile(uid, callback) {
  const userRef = doc(db, 'users', uid);
  return onSnapshot(userRef, (snap) => {
    callback(snap.exists() ? { id: snap.id, ...snap.data() } : null);
  }, (err) => {
    console.warn('User profile listener error:', err?.message);
  });
}

export function observeDeviceBlock(deviceId, callback) {
  if (!deviceId) return () => {};
  const ref = doc(db, 'blocked_devices', deviceId);
  return onSnapshot(ref, (snap) => {
    const data = snap.exists() ? snap.data() : null;
    callback(Boolean(data && data.blocked === true), data);
  }, () => {
    callback(false, null);
  });
}

export function observeMyPayments(uid, callback) {
  const q = query(
    collection(db, 'payments'),
    where('userId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(20)
  );
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  }, (err) => {
    console.warn('My payments listener:', err?.message);
  });
}

export async function submitBkashPayment({ user, userProfile, senderNumber, trxId }) {
  if (!user) throw new Error('Please sign in with Gmail first.');
  const normPhone = normalizeBangladeshPhone(senderNumber);
  if (!isValidBangladeshPhone(normPhone)) {
    throw new Error('সঠিক বাংলাদেশি bKash নাম্বার দিন (যেমন: 017XXXXXXXX)।');
  }
  const normTrx = normalizeTrxId(trxId);
  if (!isValidTrxId(normTrx)) {
    throw new Error('সঠিক Transaction ID (TrxID) দিন (৬-২০ অক্ষর/সংখ্যা)।');
  }

  const usedRef = doc(db, 'used_trx_ids', normTrx);
  const payRef = doc(db, 'payments', normTrx);

  await runTransaction(db, async (tx) => {
    const usedSnap = await tx.get(usedRef);
    const paySnap = await tx.get(payRef);
    if (usedSnap.exists() || paySnap.exists()) {
      throw new Error('এই Transaction ID (TrxID) আগে ব্যবহার করা হয়েছে! প্রতিটি TrxID একবারই ব্যবহার করা যায়।');
    }

    tx.set(usedRef, {
      trxId: normTrx,
      userId: user.uid,
      paymentId: normTrx,
      createdAt: serverTimestamp()
    });

    tx.set(payRef, {
      id: normTrx,
      trxId: normTrx,
      userId: user.uid,
      userEmail: String(user.email || '').trim().toLowerCase(),
      userName: userProfile?.displayName || user.displayName || 'REJAUL TRADER',
      senderNumber: normPhone,
      receiverNumber: BKASH_RECEIVER_NUMBER,
      amountBdt: BKASH_AMOUNT_BDT,
      status: 'PENDING',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  });

  return { trxId: normTrx, senderNumber: normPhone };
}

export async function recordSignalUsage(uid, featureType, pairName) {
  if (!uid) return;
  const userRef = doc(db, 'users', uid);
  const payload = {
    totalSignals: increment(1),
    lastSignalPair: pairName || 'EUR/USD',
    lastSignalFeature: featureType,
    lastSignalAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  if (featureType === 'LIVE_SIGNAL') {
    payload.liveSignalCount = increment(1);
  } else {
    payload.screenshotSignalCount = increment(1);
  }
  try {
    await updateDoc(userRef, payload);
  } catch (err) {
    console.warn('Usage counter update skipped:', err?.message);
  }
}

export async function saveScreenshotAnalysis(uid, resultObj) {
  if (!uid || !resultObj) return null;
  const colRef = collection(db, 'users', uid, 'analyses');
  const newDoc = doc(colRef);
  const payload = {
    id: newDoc.id,
    marketName: resultObj.marketName || 'EUR/USD',
    runningPrice: resultObj.runningPrice || '',
    direction: resultObj.direction || 'UP',
    directionBn: resultObj.directionBn || '',
    confidence: Number(resultObj.confidence || 0),
    summaryBn: resultObj.summaryBn || '',
    factors: resultObj.factors || [],
    createdAt: serverTimestamp()
  };
  await setDoc(newDoc, payload);
  return newDoc.id;
}

export function observeScreenshotAnalyses(uid, callback) {
  const q = query(
    collection(db, 'users', uid, 'analyses'),
    orderBy('createdAt', 'desc'),
    limit(20)
  );
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  }, (err) => console.warn('Analyses listener:', err?.message));
}

export async function deleteScreenshotAnalysis(uid, analysisId) {
  if (!uid || !analysisId) return;
  await deleteDoc(doc(db, 'users', uid, 'analyses', analysisId));
}

export async function saveLiveSignalRecord(uid, signalRecord) {
  if (!uid || !signalRecord) return null;
  const sigRef = doc(db, 'users', uid, 'live_signals', signalRecord.id);
  const expiresAt = Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000);
  await setDoc(sigRef, {
    ...signalRecord,
    expiresAt,
    createdAt: serverTimestamp()
  });
  return signalRecord.id;
}

export async function updateLiveSignalOutcome(uid, signalId, outcome, closePrice) {
  if (!uid || !signalId) return;
  const sigRef = doc(db, 'users', uid, 'live_signals', signalId);
  await updateDoc(sigRef, {
    outcome,
    closePrice,
    resolvedAt: serverTimestamp()
  });
}

export function observeTodayLiveSignals(uid, callback) {
  const oneDayAgo = Timestamp.fromMillis(Date.now() - 24 * 60 * 60 * 1000);
  const q = query(
    collection(db, 'users', uid, 'live_signals'),
    where('createdAt', '>=', oneDayAgo),
    orderBy('createdAt', 'desc'),
    limit(40)
  );
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  }, (err) => console.warn('Live signals listener:', err?.message));
}

// ============================================================================
// ADMIN ONLY QUERIES & MUTATIONS (Protected by firestore.rules for qytewu2@gmail.com)
// ============================================================================
export function observeAdminPayments(callback) {
  const q = query(collection(db, 'payments'), orderBy('createdAt', 'desc'), limit(100));
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  }, (err) => console.warn('Admin payments error:', err?.message));
}

export function observeAdminUsers(callback) {
  const q = query(collection(db, 'users'), orderBy('updatedAt', 'desc'), limit(120));
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  }, (err) => console.warn('Admin users error:', err?.message));
}

export async function adminApprovePayment(adminUser, payment) {
  if (!isAdminUser(adminUser)) throw new Error('Unauthorized');
  const batch = writeBatch(db);
  const payRef = doc(db, 'payments', payment.id);
  const userRef = doc(db, 'users', payment.userId);

  batch.update(payRef, {
    status: 'APPROVED',
    reviewedBy: ADMIN_EMAIL,
    reviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  batch.update(userRef, {
    isActivated: true,
    activationSource: 'BKASH_APPROVED',
    activatedAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  await batch.commit();
}

export async function adminRejectPayment(adminUser, payment, reason = 'Transaction not matched') {
  if (!isAdminUser(adminUser)) throw new Error('Unauthorized');
  const payRef = doc(db, 'payments', payment.id);
  await updateDoc(payRef, {
    status: 'REJECTED',
    reviewedBy: ADMIN_EMAIL,
    reviewedAt: serverTimestamp(),
    rejectionReason: reason,
    updatedAt: serverTimestamp()
  });
}

export async function adminToggleUserActivation(adminUser, targetUser, activate) {
  if (!isAdminUser(adminUser)) throw new Error('Unauthorized');
  const userRef = doc(db, 'users', targetUser.userId || targetUser.id);
  await updateDoc(userRef, {
    isActivated: Boolean(activate),
    activationSource: activate ? 'ADMIN_FREE' : 'REVOKED',
    activatedAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
}

export async function adminToggleUserBlock(adminUser, targetUser, block) {
  if (!isAdminUser(adminUser)) throw new Error('Unauthorized');
  const targetUid = targetUser.userId || targetUser.id;
  const batch = writeBatch(db);
  const userRef = doc(db, 'users', targetUid);
  batch.update(userRef, {
    isBlocked: Boolean(block),
    updatedAt: serverTimestamp()
  });
  if (targetUser.deviceId) {
    const devRef = doc(db, 'blocked_devices', targetUser.deviceId);
    batch.set(devRef, {
      deviceId: targetUser.deviceId,
      blocked: Boolean(block),
      blockedByUid: adminUser.uid,
      targetUserId: targetUid,
      targetEmail: targetUser.email || '',
      reason: block ? 'Blocked by admin' : 'Unblocked by admin',
      updatedAt: serverTimestamp()
    }, { merge: true });
  }
  await batch.commit();
}
