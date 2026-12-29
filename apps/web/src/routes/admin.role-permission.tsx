import { USER_ROLE, type PermissionMetaItem, type UserRole } from '@repo/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Check, Lock, Pencil, Plus, Save, ShieldCheck, Store, Users } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { SegmentedTabs } from '@/components/shared/segmented-tabs';
import { AlertBanner, Button, Card, Input, Label, Select, Switch } from '@/components/ui';
import { ApiClientError, apiFetch } from '@/lib/api-client';
import { cn } from '@/lib/utils';

interface RoleMeta {
  readonly role: UserRole;
  readonly label: string;
  readonly description: string;
  readonly locked: boolean;
}

interface RoleMatrixResponse {
  readonly roles: readonly RoleMeta[];
  readonly matrix: Record<UserRole, readonly string[]>;
  readonly catalog: readonly PermissionMetaItem[];
}

interface UserItem {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly phone: string | null;
  readonly role: UserRole;
  readonly isActive: boolean;
  readonly lastLoginAt: string | null;
}

interface StoreSettingsData {
  readonly storeName: string;
  readonly storeTagline: string | null;
  readonly storeAddress: string | null;
  readonly storePhone: string | null;
  readonly storeWhatsapp: string | null;
  readonly receiptHeader: string | null;
  readonly receiptFooter: string | null;
}

export const Route = createFileRoute('/admin/role-permission')({
  component: AdminRolePermissionPage,
});

function AdminRolePermissionPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'roles' | 'users' | 'store'>('roles');
  const [selectedRole, setSelectedRole] = useState<UserRole>(USER_ROLE.Kasir);
  const [draftPerms, setDraftPerms] = useState<Set<string>>(new Set());
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; msg: string } | null>(
    null,
  );

  // Modal User state
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserItem | null>(null);
  const [userName, setUserName] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [userPhone, setUserPhone] = useState('');
  const [userPassword, setUserPassword] = useState('');
  const [userRole, setUserRole] = useState<UserRole>(USER_ROLE.Kasir);
  const [userActive, setUserActive] = useState(true);

  // Store Settings state
  const [storeName, setStoreName] = useState('');
  const [storeTagline, setStoreTagline] = useState('');
  const [storeAddress, setStoreAddress] = useState('');
  const [storePhone, setStorePhone] = useState('');
  const [storeWhatsapp, setStoreWhatsapp] = useState('');
  const [receiptHeader, setReceiptHeader] = useState('');
  const [receiptFooter, setReceiptFooter] = useState('');

  const rolesQuery = useQuery({
    queryKey: ['admin-role-matrix'],
    queryFn: () => apiFetch<RoleMatrixResponse>('/api/admin/roles'),
  });

  const usersQuery = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => apiFetch<{ items: UserItem[] }>('/api/admin/users'),
  });

  const settingsQuery = useQuery({
    queryKey: ['admin-store-settings'],
    queryFn: () => apiFetch<{ item: StoreSettingsData | null }>('/api/admin/settings'),
  });

  useEffect(() => {
    const perms = rolesQuery.data?.matrix[selectedRole];
    if (perms) {
      setDraftPerms(new Set(perms));
    }
  }, [rolesQuery.data, selectedRole]);

  useEffect(() => {
    const s = settingsQuery.data?.item;
    if (!s) return;
    setStoreName(s.storeName);
    setStoreTagline(s.storeTagline ?? '');
    setStoreAddress(s.storeAddress ?? '');
    setStorePhone(s.storePhone ?? '');
    setStoreWhatsapp(s.storeWhatsapp ?? '');
    setReceiptHeader(s.receiptHeader ?? '');
    setReceiptFooter(s.receiptFooter ?? '');
  }, [settingsQuery.data]);

  const savePermissionsMutation = useMutation({
    mutationFn: () =>
      apiFetch<RoleMatrixResponse>(`/api/admin/roles/${selectedRole}/permissions`, {
        method: 'PUT',
        body: JSON.stringify({ permissions: Array.from(draftPerms) }),
      }),
    onSuccess: async () => {
      setFeedback({
        tone: 'success',
        msg: `Hak akses role '${selectedRole}' berhasil diperbarui dan langsung berlaku.`,
      });
      await queryClient.invalidateQueries({ queryKey: ['admin-role-matrix'] });
      await queryClient.invalidateQueries({ queryKey: ['auth-me'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal menyimpan permission role.',
      });
    },
  });

  const saveUserMutation = useMutation({
    mutationFn: () => {
      if (editingUser) {
        return apiFetch(`/api/admin/users/${editingUser.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: userName.trim(),
            phone: userPhone.trim() || null,
            role: userRole,
            isActive: userActive,
            ...(userPassword.trim() ? { password: userPassword.trim() } : {}),
          }),
        });
      }
      return apiFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          name: userName.trim(),
          email: userEmail.trim(),
          phone: userPhone.trim() || null,
          password: userPassword,
          role: userRole,
          isActive: userActive,
        }),
      });
    },
    onSuccess: async () => {
      setFeedback({
        tone: 'success',
        msg: editingUser ? 'Data pengguna diperbarui.' : 'Pengguna baru berhasil ditambahkan.',
      });
      setUserModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal menyimpan pengguna.',
      });
    },
  });

  const saveSettingsMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          storeName: storeName.trim(),
          storeTagline: storeTagline.trim() || null,
          storeAddress: storeAddress.trim() || null,
          storePhone: storePhone.trim() || null,
          storeWhatsapp: storeWhatsapp.trim() || null,
          receiptHeader: receiptHeader.trim() || null,
          receiptFooter: receiptFooter.trim() || null,
        }),
      }),
    onSuccess: async () => {
      setFeedback({ tone: 'success', msg: 'Pengaturan toko berhasil disimpan.' });
      await queryClient.invalidateQueries({ queryKey: ['admin-store-settings'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal menyimpan pengaturan toko.',
      });
    },
  });

  const openCreateUser = () => {
    setEditingUser(null);
    setUserName('');
    setUserEmail('');
    setUserPhone('');
    setUserPassword('');
    setUserRole(USER_ROLE.Kasir);
    setUserActive(true);
    setUserModalOpen(true);
  };

  const openEditUser = (u: UserItem) => {
    setEditingUser(u);
    setUserName(u.name);
    setUserEmail(u.email);
    setUserPhone(u.phone ?? '');
    setUserPassword('');
    setUserRole(u.role);
    setUserActive(u.isActive);
    setUserModalOpen(true);
  };

  const togglePermission = (permKey: string) => {
    if (selectedRole === USER_ROLE.Superadmin) return;
    setDraftPerms((prev) => {
      const next = new Set(prev);
      if (next.has(permKey)) {
        next.delete(permKey);
      } else {
        next.add(permKey);
      }
      return next;
    });
  };

  const toggleGroupPermissions = (keys: readonly string[]) => {
    if (selectedRole === USER_ROLE.Superadmin) return;
    setDraftPerms((prev) => {
      const next = new Set(prev);
      const allChecked = keys.every((k) => next.has(k));
      for (const k of keys) {
        if (allChecked) {
          next.delete(k);
        } else {
          next.add(k);
        }
      }
      return next;
    });
  };

  const rolesList = rolesQuery.data?.roles ?? [];
  const catalog = rolesQuery.data?.catalog ?? [];
  const groupedCatalog = catalog.reduce<Record<string, PermissionMetaItem[]>>((acc, item) => {
    const list = acc[item.group] ?? [];
    list.push(item);
    acc[item.group] = list;
    return acc;
  }, {});

  const selectedRoleMeta = rolesList.find((r) => r.role === selectedRole);
  const isLockedRole = selectedRoleMeta?.locked ?? selectedRole === USER_ROLE.Superadmin;
  const savedRolePerms = rolesQuery.data?.matrix[selectedRole] ?? [];
  const hasUnsavedPermissionChanges =
    !isLockedRole &&
    (draftPerms.size !== savedRolePerms.length || savedRolePerms.some((p) => !draftPerms.has(p)));

  return (
    <div className="space-y-4">
      <PageHeader
        title="Role, Permission & Pengguna"
        description="Atur hak akses untuk Superadmin, Pimpinan, dan Kasir serta kelola akun pengguna toko."
      />

      {feedback ? (
        <AlertBanner
          tone={feedback.tone}
          message={feedback.msg}
          onClose={() => setFeedback(null)}
        />
      ) : null}

      <SegmentedTabs
        value={activeTab}
        onChange={(v) => setActiveTab(v)}
        items={[
          { id: 'roles', label: 'Role & Permission', icon: ShieldCheck },
          { id: 'users', label: 'Manajemen Pengguna', icon: Users },
          { id: 'store', label: 'Pengaturan Toko', icon: Store },
        ]}
      />

      {activeTab === 'roles' ? (
        <Card className="overflow-hidden p-0">
          <div className="grid lg:grid-cols-12">
            {/* Kiri: Daftar Role Menyatu */}
            <div className="space-y-2 border-b border-border bg-muted/20 p-4 lg:col-span-4 lg:border-b-0 lg:border-r">
              <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Pilih Role
              </p>
              <div className="space-y-1.5">
                {rolesList.map((r) => {
                  const active = selectedRole === r.role;
                  const count = rolesQuery.data?.matrix[r.role].length ?? 0;
                  return (
                    <button
                      key={r.role}
                      type="button"
                      onClick={() => setSelectedRole(r.role)}
                      className={cn(
                        'w-full rounded-lg px-3.5 py-3 text-left transition-all',
                        active
                          ? 'bg-card shadow-2xs ring-1 ring-border'
                          : 'bg-transparent hover:bg-muted/60',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-xs font-semibold text-foreground">
                          <span
                            aria-hidden="true"
                            className={cn(
                              'h-1.5 w-1.5 rounded-full transition-colors',
                              active ? 'bg-primary' : 'bg-muted-foreground/35',
                            )}
                          />
                          <span>{r.label}</span>
                        </span>
                        {r.locked ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                            <Lock className="h-3 w-3" />
                            Akses Penuh
                          </span>
                        ) : (
                          <span className="text-[11px] font-medium tabular-nums text-muted-foreground">
                            {String(count)} / {String(catalog.length)} izin
                          </span>
                        )}
                      </div>
                      <p className="mt-1 pl-3.5 text-[11px] leading-relaxed text-muted-foreground">
                        {r.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Kanan: Daftar Permission Tanpa Kotak Bertumpuk */}
            <div className="flex flex-col lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-foreground">
                      Hak Akses {selectedRoleMeta?.label ?? selectedRole}
                    </h2>
                    <span className="text-[11px] tabular-nums text-muted-foreground">
                      · {String(isLockedRole ? catalog.length : draftPerms.size)} dari{' '}
                      {String(catalog.length)} aktif
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {isLockedRole
                      ? 'Superadmin memiliki seluruh hak akses permanen dan tidak dapat dibatasi.'
                      : 'Pilih fitur yang diizinkan untuk role ini, lalu simpan perubahan.'}
                  </p>
                </div>
                {!isLockedRole ? (
                  <Button
                    size="sm"
                    disabled={savePermissionsMutation.isPending || !hasUnsavedPermissionChanges}
                    onClick={() => savePermissionsMutation.mutate()}
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savePermissionsMutation.isPending ? 'Menyimpan...' : 'Simpan Perubahan'}
                  </Button>
                ) : null}
              </div>

              <div className="divide-y divide-border/70 px-5">
                {Object.entries(groupedCatalog).map(([groupName, groupItems]) => {
                  const groupKeys = groupItems.map((i) => i.key);
                  const groupAllChecked = isLockedRole || groupKeys.every((k) => draftPerms.has(k));
                  return (
                    <div key={groupName} className="space-y-2.5 py-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          {groupName}
                        </h3>
                        {!isLockedRole ? (
                          <button
                            type="button"
                            onClick={() => toggleGroupPermissions(groupKeys)}
                            className="text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                          >
                            {groupAllChecked ? 'Lepas grup' : 'Pilih grup'}
                          </button>
                        ) : null}
                      </div>

                      <div className="grid gap-1.5 sm:grid-cols-2">
                        {groupItems.map((perm) => {
                          const checked = isLockedRole || draftPerms.has(perm.key);
                          return (
                            <button
                              key={perm.key}
                              type="button"
                              role="checkbox"
                              aria-checked={checked}
                              disabled={isLockedRole}
                              onClick={() => togglePermission(perm.key)}
                              className={cn(
                                'group flex items-start gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors',
                                checked
                                  ? 'bg-muted/60 text-foreground'
                                  : 'bg-transparent text-muted-foreground',
                                isLockedRole
                                  ? 'cursor-not-allowed opacity-75'
                                  : 'hover:bg-muted/80',
                              )}
                            >
                              <span
                                aria-hidden="true"
                                className={cn(
                                  'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border transition-colors',
                                  checked
                                    ? 'border-primary bg-primary text-primary-foreground'
                                    : 'border-input bg-background group-hover:border-muted-foreground/60',
                                )}
                              >
                                {checked ? <Check className="h-3 w-3 stroke-[2.5]" /> : null}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block text-xs font-medium leading-snug text-foreground">
                                  {perm.label}
                                </span>
                                <span className="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">
                                  {perm.description}
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </Card>
      ) : null}

      {activeTab === 'users' ? (
        <Card className="overflow-hidden p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Daftar Pengguna</h2>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {String((usersQuery.data?.items ?? []).length)} akun terdaftar pada panel admin.
              </p>
            </div>
            <Button size="sm" onClick={openCreateUser}>
              <Plus />
              Tambah Pengguna
            </Button>
          </div>

          <div className="dms-table-wrapper border-t border-border/70">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-border/70 bg-muted/40 text-[11px] font-medium text-muted-foreground">
                <tr>
                  <th className="px-5 py-2.5">Nama</th>
                  <th className="px-4 py-2.5">Email</th>
                  <th className="px-4 py-2.5">No. HP</th>
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-5 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {(usersQuery.data?.items ?? []).map((u) => (
                  <tr key={u.id} className="transition-colors hover:bg-muted/30">
                    <td className="px-5 py-3 font-medium text-foreground">{u.name}</td>
                    <td className="px-4 py-3 text-muted-foreground">{u.email}</td>
                    <td className="px-4 py-3 text-muted-foreground">{u.phone ?? '—'}</td>
                    <td className="px-4 py-3 capitalize font-medium text-foreground">{u.role}</td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1.5 font-medium',
                          u.isActive ? 'text-foreground' : 'text-destructive-fg',
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            'h-1.5 w-1.5 rounded-full',
                            u.isActive ? 'bg-success' : 'bg-destructive',
                          )}
                        />
                        {u.isActive ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Button size="sm" variant="outline" onClick={() => openEditUser(u)}>
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {activeTab === 'store' ? (
        <Card className="overflow-hidden p-0">
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              saveSettingsMutation.mutate();
            }}
          >
            <div className="divide-y divide-border">
              <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-12 lg:gap-8">
                <div className="space-y-1 lg:col-span-4">
                  <h2 className="text-sm font-semibold text-foreground">Identitas &amp; Kontak</h2>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Nama toko, tagline, alamat, dan kontak utama untuk nota transaksi serta sistem
                    operasional.
                  </p>
                </div>
                <div className="space-y-4 lg:col-span-8">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="st-name">Nama Toko / Unit Bisnis</Label>
                      <Input
                        id="st-name"
                        required
                        value={storeName}
                        onChange={(e) => setStoreName(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="st-tagline">Tagline</Label>
                      <Input
                        id="st-tagline"
                        value={storeTagline}
                        onChange={(e) => setStoreTagline(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="st-phone">Telepon Toko</Label>
                      <Input
                        id="st-phone"
                        value={storePhone}
                        onChange={(e) => setStorePhone(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="st-wa">Nomor WhatsApp Admin</Label>
                      <Input
                        id="st-wa"
                        value={storeWhatsapp}
                        onChange={(e) => setStoreWhatsapp(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="st-addr">Alamat Toko</Label>
                    <Input
                      id="st-addr"
                      value={storeAddress}
                      onChange={(e) => setStoreAddress(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-12 lg:gap-8">
                <div className="space-y-1 lg:col-span-4">
                  <h2 className="text-sm font-semibold text-foreground">Teks Struk Kasir</h2>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Keterangan pembuka dan penutup yang dicetak pada nota penjualan POS.
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:col-span-8">
                  <div className="space-y-1.5">
                    <Label htmlFor="st-rh">Header Struk</Label>
                    <Input
                      id="st-rh"
                      value={receiptHeader}
                      onChange={(e) => setReceiptHeader(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="st-rf">Footer Struk</Label>
                    <Input
                      id="st-rf"
                      value={receiptFooter}
                      onChange={(e) => setReceiptFooter(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end border-t border-border bg-muted/25 px-5 py-3.5 sm:px-6">
              <Button type="submit" size="sm" disabled={saveSettingsMutation.isPending}>
                <Save className="h-3.5 w-3.5" />
                {saveSettingsMutation.isPending ? 'Menyimpan...' : 'Simpan Pengaturan Toko'}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      <FormDialog
        open={userModalOpen}
        onOpenChange={setUserModalOpen}
        title={editingUser ? 'Edit Pengguna' : 'Tambah Pengguna Baru'}
        description="Tetapkan role pengguna antara Superadmin, Pimpinan, atau Kasir."
        widthClassName="max-w-md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveUserMutation.mutate();
          }}
          className="space-y-3"
        >
          <div className="space-y-1.5">
            <Label htmlFor="usr-name">Nama Lengkap</Label>
            <Input
              id="usr-name"
              required
              value={userName}
              onChange={(e) => setUserName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="usr-email">Email Login</Label>
            <Input
              id="usr-email"
              type="email"
              required
              disabled={Boolean(editingUser)}
              value={userEmail}
              onChange={(e) => setUserEmail(e.target.value)}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="usr-phone">No. HP (Opsional)</Label>
              <Input
                id="usr-phone"
                value={userPhone}
                onChange={(e) => setUserPhone(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="usr-role">Role</Label>
              <Select
                id="usr-role"
                value={userRole}
                onChange={(e) => setUserRole(e.target.value as UserRole)}
              >
                <option value={USER_ROLE.Superadmin}>Superadmin</option>
                <option value={USER_ROLE.Pimpinan}>Pimpinan</option>
                <option value={USER_ROLE.Kasir}>Kasir</option>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="usr-pass">
              {editingUser ? 'Kata Sandi Baru (Kosongkan jika tidak diubah)' : 'Kata Sandi'}
            </Label>
            <Input
              id="usr-pass"
              type="password"
              required={!editingUser}
              minLength={6}
              value={userPassword}
              onChange={(e) => setUserPassword(e.target.value)}
            />
          </div>
          <div className="flex items-center justify-between rounded-lg bg-muted/35 px-3 py-2">
            <div>
              <p className="text-xs font-medium text-foreground">Akun Aktif</p>
              <p className="text-[11px] text-muted-foreground">
                Izinkan pengguna ini masuk ke panel
              </p>
            </div>
            <Switch checked={userActive} onCheckedChange={setUserActive} />
          </div>
          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setUserModalOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" size="sm" disabled={saveUserMutation.isPending}>
              {saveUserMutation.isPending ? 'Menyimpan...' : 'Simpan Pengguna'}
            </Button>
          </div>
        </form>
      </FormDialog>
    </div>
  );
}
