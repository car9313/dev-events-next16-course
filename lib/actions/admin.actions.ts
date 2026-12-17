'use server';

import { and, asc, count, desc, eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { hashPassword } from 'better-auth/crypto';

import { normalizeEmail } from '../auth/email';
import { requirePermission } from '../auth/guards';
import type { UserRole } from '../auth/session';
import { db } from '../db/client';
import { accounts, auditLog, roleRequests, USER_ROLES, users } from '../db/schema';

export type AdminField = 'name' | 'email' | 'password' | 'role';
export type AdminFieldErrors = Partial<Record<AdminField, string>>;

export type AdminActionResult =
  | { ok: true }
  | {
      ok: false;
      status: number;
      code?: string;
      message: string;
      fieldErrors?: AdminFieldErrors;
    };

export type AdminFormState = {
  ok: boolean;
  message?: string;
  fieldErrors?: AdminFieldErrors;
};

export type AdminUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: Date;
};

export type RoleRequestView = {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  requestedRole: 'organizer';
  status: 'pending' | 'approved' | 'rejected';
  createdAt: Date;
};

export type AuditEntryView = {
  id: string;
  action: string;
  details: string | null;
  createdAt: Date;
  actorName: string;
  targetName: string;
  targetEmail: string;
};

export type PendingRequestView = {
  id: string;
  requestedRole: 'organizer';
  createdAt: Date;
};

function authFailure(code: 'UNAUTHENTICATED' | 'FORBIDDEN'): AdminActionResult {
  return {
    ok: false,
    status: code === 'UNAUTHENTICATED' ? 401 : 403,
    code,
    message:
      code === 'UNAUTHENTICATED'
        ? 'Necesitás iniciar sesión.'
        : 'No tenés permiso para realizar esta acción.',
  };
}

async function writeAudit(
  actorId: string,
  targetUserId: string,
  action: string,
  details: string,
): Promise<void> {
  await db.insert(auditLog).values({
    id: crypto.randomUUID(),
    actorId,
    targetUserId,
    action,
    details,
  });
}

/** Un attendee solicita el rol de organizador; una pendiente por vez. */
export async function requestOrganizerRole(): Promise<AdminActionResult> {
  const authz = await requirePermission('role:request');
  if (!authz.ok) return authFailure(authz.code);

  const [existing] = await db
    .select({ id: roleRequests.id })
    .from(roleRequests)
    .where(and(eq(roleRequests.userId, authz.user.id), eq(roleRequests.status, 'pending')))
    .limit(1);
  if (existing) {
    return {
      ok: false,
      status: 409,
      code: 'REQUEST_PENDING',
      message: 'Ya tenés una solicitud pendiente.',
    };
  }

  await db.insert(roleRequests).values({
    id: crypto.randomUUID(),
    userId: authz.user.id,
    requestedRole: 'organizer',
    status: 'pending',
  });
  return { ok: true };
}

export async function cancelOrganizerRoleRequest(): Promise<AdminActionResult> {
  const authz = await requirePermission('role:request');
  if (!authz.ok) return authFailure(authz.code);

  await db
    .delete(roleRequests)
    .where(and(eq(roleRequests.userId, authz.user.id), eq(roleRequests.status, 'pending')));
  return { ok: true };
}

export async function getMyPendingRoleRequest(): Promise<PendingRequestView | null> {
  const authz = await requirePermission('role:request');
  if (!authz.ok) return null;

  const [row] = await db
    .select({
      id: roleRequests.id,
      requestedRole: roleRequests.requestedRole,
      createdAt: roleRequests.createdAt,
    })
    .from(roleRequests)
    .where(and(eq(roleRequests.userId, authz.user.id), eq(roleRequests.status, 'pending')))
    .limit(1);
  return row ?? null;
}

export async function getPendingRoleRequests(): Promise<RoleRequestView[]> {
  const authz = await requirePermission('role:manage');
  if (!authz.ok) return [];

  return db
    .select({
      id: roleRequests.id,
      userId: roleRequests.userId,
      userName: users.name,
      userEmail: users.email,
      requestedRole: roleRequests.requestedRole,
      status: roleRequests.status,
      createdAt: roleRequests.createdAt,
    })
    .from(roleRequests)
    .innerJoin(users, eq(roleRequests.userId, users.id))
    .where(eq(roleRequests.status, 'pending'))
    .orderBy(asc(roleRequests.createdAt));
}

export async function approveRoleRequest(requestId: string): Promise<AdminActionResult> {
  const authz = await requirePermission('role:manage');
  if (!authz.ok) return authFailure(authz.code);

  const [request] = await db
    .select()
    .from(roleRequests)
    .where(eq(roleRequests.id, requestId))
    .limit(1);
  if (!request) {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'La solicitud no existe.' };
  }
  if (request.status !== 'pending') {
    return {
      ok: false,
      status: 409,
      code: 'REQUEST_NOT_PENDING',
      message: 'La solicitud ya fue revisada.',
    };
  }

  const now = new Date();
  await db
    .update(users)
    .set({ role: request.requestedRole, updatedAt: now })
    .where(eq(users.id, request.userId));
  await db
    .update(roleRequests)
    .set({ status: 'approved', reviewedBy: authz.user.id, reviewedAt: now })
    .where(eq(roleRequests.id, request.id));
  await writeAudit(
    authz.user.id,
    request.userId,
    'request_approved',
    `Solicitud aprobada: rol ${request.requestedRole}`,
  );
  return { ok: true };
}

export async function rejectRoleRequest(requestId: string): Promise<AdminActionResult> {
  const authz = await requirePermission('role:manage');
  if (!authz.ok) return authFailure(authz.code);

  const [request] = await db
    .select()
    .from(roleRequests)
    .where(eq(roleRequests.id, requestId))
    .limit(1);
  if (!request) {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'La solicitud no existe.' };
  }
  if (request.status !== 'pending') {
    return {
      ok: false,
      status: 409,
      code: 'REQUEST_NOT_PENDING',
      message: 'La solicitud ya fue revisada.',
    };
  }

  await db
    .update(roleRequests)
    .set({ status: 'rejected', reviewedBy: authz.user.id, reviewedAt: new Date() })
    .where(eq(roleRequests.id, request.id));
  await writeAudit(
    authz.user.id,
    request.userId,
    'request_rejected',
    `Solicitud de rol ${request.requestedRole} rechazada`,
  );
  return { ok: true };
}

/**
 * Un admin crea una cuenta nueva (nombre, email, contraseña inicial y rol).
 * No usa la API de signUp de better-auth para no abrir una sesión del usuario
 * nuevo ni cerrar la del admin: inserta `users` + `accounts` con el hash.
 */
export async function createUserByAdmin(
  nameInput: string,
  emailInput: string,
  password: string,
  roleInput: string,
): Promise<AdminActionResult> {
  const authz = await requirePermission('user:manage');
  if (!authz.ok) return authFailure(authz.code);

  const name = nameInput.trim();
  const email = normalizeEmail(emailInput);
  const fieldErrors: AdminFieldErrors = {};

  if (!name) fieldErrors.name = 'Ingresá un nombre.';
  if (!email) {
    fieldErrors.email = 'Ingresá un email.';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    fieldErrors.email = 'El email no es válido.';
  }
  if (password.length < 8) {
    fieldErrors.password = 'La contraseña debe tener al menos 8 caracteres.';
  }
  if (!USER_ROLES.includes(roleInput as UserRole)) {
    fieldErrors.role = 'Elegí un rol válido.';
  }
  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Revisá los campos marcados.',
      fieldErrors,
    };
  }

  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (existing) {
    return {
      ok: false,
      status: 409,
      code: 'EMAIL_TAKEN',
      message: 'Ya existe una cuenta con ese email.',
      fieldErrors: { email: 'Ya existe una cuenta con ese email.' },
    };
  }

  const role = roleInput as UserRole;
  const userId = crypto.randomUUID();
  const passwordHash = await hashPassword(password);
  await db.insert(users).values({ id: userId, email, name, role });
  await db.insert(accounts).values({
    id: crypto.randomUUID(),
    accountId: userId,
    providerId: 'credential',
    userId,
    password: passwordHash,
  });
  await writeAudit(authz.user.id, userId, 'user_created', `Cuenta creada con rol ${role}`);
  return { ok: true };
}

export async function changeUserRole(
  targetUserId: string,
  newRole: string,
): Promise<AdminActionResult> {
  const authz = await requirePermission('user:manage');
  if (!authz.ok) return authFailure(authz.code);

  if (!USER_ROLES.includes(newRole as UserRole)) {
    return { ok: false, status: 400, code: 'VALIDATION_ERROR', message: 'Rol inválido.' };
  }
  if (!targetUserId) {
    return { ok: false, status: 400, code: 'VALIDATION_ERROR', message: 'Falta el usuario.' };
  }
  if (targetUserId === authz.user.id) {
    return {
      ok: false,
      status: 400,
      code: 'CANNOT_CHANGE_OWN_ROLE',
      message: 'No podés cambiar tu propio rol.',
    };
  }

  const [target] = await db
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(eq(users.id, targetUserId))
    .limit(1);
  if (!target) {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'El usuario no existe.' };
  }
  const role = newRole as UserRole;
  if (target.role === role) {
    return {
      ok: false,
      status: 400,
      code: 'SAME_ROLE',
      message: 'El usuario ya tiene ese rol.',
    };
  }

  // Defensa para el futuro (hoy el actor admin no puede cambiar su propio rol,
  // así que siempre queda al menos el actor como admin).
  if (target.role === 'admin' && role !== 'admin') {
    const [row] = await db
      .select({ total: count() })
      .from(users)
      .where(eq(users.role, 'admin'));
    if (Number(row?.total ?? 0) <= 1) {
      return {
        ok: false,
        status: 409,
        code: 'LAST_ADMIN',
        message: 'No se puede quedar el sistema sin administradores.',
      };
    }
  }

  await db.update(users).set({ role, updatedAt: new Date() }).where(eq(users.id, target.id));
  await writeAudit(authz.user.id, target.id, 'role_changed', `${target.role} → ${role}`);
  return { ok: true };
}

export async function getAdminUsers(): Promise<AdminUser[]> {
  const authz = await requirePermission('user:manage');
  if (!authz.ok) return [];

  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      createdAt: users.createdAt,
    })
    .from(users)
    .orderBy(asc(users.createdAt));
  return rows.map((row) => ({ ...row, role: row.role as UserRole }));
}

export async function getAuditLog(limit = 20): Promise<AuditEntryView[]> {
  const authz = await requirePermission('user:manage');
  if (!authz.ok) return [];

  const actor = alias(users, 'actor');
  const target = alias(users, 'target');
  const safeLimit = Math.min(Math.max(limit, 1), 100);

  return db
    .select({
      id: auditLog.id,
      action: auditLog.action,
      details: auditLog.details,
      createdAt: auditLog.createdAt,
      actorName: actor.name,
      targetName: target.name,
      targetEmail: target.email,
    })
    .from(auditLog)
    .innerJoin(actor, eq(auditLog.actorId, actor.id))
    .innerJoin(target, eq(auditLog.targetUserId, target.id))
    .orderBy(desc(auditLog.createdAt))
    .limit(safeLimit);
}

function toFormState(result: AdminActionResult): AdminFormState {
  return result.ok
    ? { ok: true }
    : { ok: false, message: result.message, fieldErrors: result.fieldErrors };
}

export async function requestOrganizerRoleAction(): Promise<AdminFormState> {
  const result = await requestOrganizerRole();
  if (!result.ok) return toFormState(result);
  revalidatePath('/account');
  redirect('/account');
  return { ok: true };
}

export async function cancelOrganizerRoleRequestAction(): Promise<AdminFormState> {
  const result = await cancelOrganizerRoleRequest();
  if (!result.ok) return toFormState(result);
  revalidatePath('/account');
  redirect('/account');
  return { ok: true };
}

export async function reviewRoleRequestAction(
  _prev: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const requestId = formData.get('requestId');
  const decision = formData.get('decision');
  if (typeof requestId !== 'string' || !requestId.trim()) {
    return { ok: false, message: 'Falta la solicitud.' };
  }
  if (decision !== 'approve' && decision !== 'reject') {
    return { ok: false, message: 'Decisión inválida.' };
  }

  const result =
    decision === 'approve'
      ? await approveRoleRequest(requestId.trim())
      : await rejectRoleRequest(requestId.trim());
  if (!result.ok) return toFormState(result);
  revalidatePath('/admin');
  redirect('/admin');
  return { ok: true };
}

export async function createUserAction(
  _prev: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const read = (key: string) => {
    const value = formData.get(key);
    return typeof value === 'string' ? value.trim() : '';
  };

  const result = await createUserByAdmin(
    read('name'),
    read('email'),
    read('password'),
    read('role'),
  );
  if (!result.ok) return toFormState(result);
  revalidatePath('/admin');
  redirect('/admin');
  return { ok: true };
}

export async function changeUserRoleAction(
  _prev: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const userId = formData.get('userId');
  const role = formData.get('role');
  if (typeof userId !== 'string' || !userId.trim() || typeof role !== 'string') {
    return { ok: false, message: 'Faltan datos del usuario.' };
  }

  const result = await changeUserRole(userId.trim(), role);
  if (!result.ok) return toFormState(result);
  revalidatePath('/admin');
  redirect('/admin');
  return { ok: true };
}
