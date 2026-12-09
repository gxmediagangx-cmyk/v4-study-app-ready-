'use client';

import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const measurementIdOverride =
  process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID?.trim() || firebaseConfig.measurementId;

const resolvedFirebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim() || firebaseConfig.apiKey,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim() || firebaseConfig.authDomain,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() || firebaseConfig.projectId,
  storageBucket:
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim() || firebaseConfig.storageBucket,
  messagingSenderId:
    process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID?.trim() ||
    firebaseConfig.messagingSenderId,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID?.trim() || firebaseConfig.appId,
  ...(measurementIdOverride ? { measurementId: measurementIdOverride } : {}),
};

export const FIREBASE_PROJECT_ID = resolvedFirebaseConfig.projectId;
export const FIREBASE_DATABASE_ID =
  process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID?.trim() ||
  firebaseConfig.firestoreDatabaseId ||
  '(default)';

const app = getApps().length > 0 ? getApp() : initializeApp(resolvedFirebaseConfig);

function createFirestoreInstance(): Firestore {
  const useNamedDatabase = Boolean(
    FIREBASE_DATABASE_ID && FIREBASE_DATABASE_ID !== '(default)'
  );
  if (typeof window === 'undefined') {
    return useNamedDatabase
      ? getFirestore(app, FIREBASE_DATABASE_ID)
      : getFirestore(app);
  }
  try {
    const settings = {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    };
    return useNamedDatabase
      ? initializeFirestore(app, settings, FIREBASE_DATABASE_ID)
      : initializeFirestore(app, settings);
  } catch {
    return useNamedDatabase
      ? getFirestore(app, FIREBASE_DATABASE_ID)
      : getFirestore(app);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

const testedUids = new Set<string>();

export async function testConnection(uid?: string): Promise<void> {
  if (typeof window === 'undefined' || !uid || testedUids.has(uid)) return;
  testedUids.add(uid);
  try {
    await getDocFromServer(doc(db, 'users', uid, 'private', 'profile'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore appears offline; using local persistence.');
    }
  }
}
