import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type { FactCheckReport, NewsProject, PushNotificationItem, ScheduledPost } from '../types';

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned || `doc-${Date.now()}`;
}

export async function saveProjectToCloud(project: NewsProject): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const docId = sanitizeId(project.id);
  const path = `projects/${docId}`;
  const docRef = doc(db, 'projects', docId);
  try {
    const existingSnap = await getDoc(docRef);
    const mutableFields = {
      title: project.title.slice(0, 180) || 'Proyek Berita',
      summary: (project.summary || '').slice(0, 2000),
      category: (project.category || 'Berita').slice(0, 60),
      language: project.language.slice(0, 16),
      aspectRatio: project.aspectRatio,
      avatarId: (project.avatarId || 'narrator-tegas').slice(0, 64),
      factCheckStatus: project.factCheckStatus,
      accuracyScore: Math.max(0, Math.min(100, Number(project.accuracyScore) || 0)),
      tags: project.tags.slice(0, 10).map((t) => String(t).slice(0, 64)),
      updatedAt: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      await updateDoc(docRef, mutableFields);
    } else {
      await setDoc(docRef, {
        ownerId: user.uid,
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function loadScheduledPostsFromCloud(): Promise<ScheduledPost[]> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return [];
  const path = 'schedules';
  try {
    const q = query(collection(db, path), where('ownerId', '==', user.uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: String(data.title || ''),
        platform: data.platform,
        scheduledDate: String(data.scheduledDate || '2026-12-12'),
        scheduledTime: String(data.scheduledTime || '09:00'),
        status: data.status || 'scheduled',
        autoPublish: Boolean(data.autoPublish),
        caption: String(data.caption || ''),
        tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
      } as ScheduledPost;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createScheduleInCloud(post: ScheduledPost): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const docId = sanitizeId(post.id);
  const path = `schedules/${docId}`;
  const docRef = doc(db, 'schedules', docId);
  try {
    await setDoc(docRef, {
      ownerId: user.uid,
      title: post.title.slice(0, 180),
      platform: post.platform,
      scheduledDate: post.scheduledDate,
      scheduledTime: post.scheduledTime,
      status: 'scheduled',
      autoPublish: Boolean(post.autoPublish),
      caption: (post.caption || '').slice(0, 1000),
      tags: post.tags.slice(0, 10).map((t) => String(t).slice(0, 64)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateScheduleStatusInCloud(
  scheduleId: string,
  status: 'published' | 'cancelled',
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const docId = sanitizeId(scheduleId);
  const path = `schedules/${docId}`;
  try {
    await updateDoc(doc(db, 'schedules', docId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteScheduleInCloud(scheduleId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const docId = sanitizeId(scheduleId);
  const path = `schedules/${docId}`;
  try {
    await deleteDoc(doc(db, 'schedules', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveFactCheckToCloud(report: FactCheckReport): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const docId = sanitizeId(report.id);
  const path = `factChecks/${docId}`;
  try {
    await setDoc(doc(db, 'factChecks', docId), {
      ownerId: user.uid,
      headline: report.headline.slice(0, 200),
      claimText: report.claimText.slice(0, 2500),
      verdict: report.verdict,
      accuracyScore: Math.max(0, Math.min(100, Math.round(report.accuracyScore))),
      summary: report.summary.slice(0, 2000),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function saveNotificationToCloud(item: PushNotificationItem): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const docId = sanitizeId(item.id);
  const path = `notifications/${docId}`;
  try {
    await setDoc(doc(db, 'notifications', docId), {
      ownerId: user.uid,
      title: item.title.slice(0, 200),
      category: item.category.slice(0, 60),
      summary: item.summary.slice(0, 800),
      isRead: Boolean(item.isRead),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}
