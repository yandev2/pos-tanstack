import { USER_ROLE, type PermissionMetaItem, type UserRole } from '@repo/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Lock, Pencil, Plus, Save, ShieldCheck, Store, Users } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { SegmentedTabs } from '@/components/shared/segmented-tabs';
import { AlertBanner, Badge, Button, Card, Input, Label, Select } from '@/components/ui';
import { ApiClientError, apiFetch } from '@/lib/api-client';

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
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="space-y-2.5 lg:col-span-4">
            {rolesList.map((r) => {
              const active = selectedRole === r.role;
              const count = rolesQuery.data?.matrix[r.role].length ?? 0;
              return (
                <button
                  key={r.role}
                  type="button"
                  onClick={() => setSelectedRole(r.role)}
                  className={`w-full rounded-xl border p-3.5 text-left transition ${
                    active
                      ? 'border-primary bg-primary/8 shadow-xs'
                      : 'border-border bg-card hover:bg-muted/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">{r.label}</span>
                    {r.locked ? (
                      <Badge tone="info">
                        <Lock className="mr-1 h-3 w-3" />
                        Penuh
                      </Badge>
                    ) : (
                      <Badge tone="neutral">{String(count)} izin</Badge>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">{r.description}</p>
                </button>
              );
            })}
          </div>

          <Card className="space-y-4 p-4 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div>
                <h2 className="text-xs font-semibold text-foreground">
                  Hak Akses Role: {selectedRoleMeta?.label ?? selectedRole}
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  {isLockedRole
                    ? 'Superadmin memiliki seluruh hak akses permanen dan tidak dapat dibatasi.'
                    : 'Centang modul & fitur yang boleh diakses oleh role ini.'}
                </p>
              </div>
              {!isLockedRole ? (
                <Button
                  size="sm"
                  disabled={savePermissionsMutation.isPending}
                  onClick={() => savePermissionsMutation.mutate()}
                >
                  <Save className="h-3.5 w-3.5" />
                  {savePermissionsMutation.isPending ? 'Menyimpan...' : 'Simpan Permission'}
                </Button>
              ) : null}
            </div>

            <div className="space-y-4">
              {Object.entries(groupedCatalog).map(([groupName, groupItems]) => (
                <div key={groupName} className="space-y-2">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {groupName}
                  </h3>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {groupItems.map((perm) => {
                      const checked = isLockedRole || draftPerms.has(perm.key);
                      return (
                        <label
                          key={perm.key}
                          className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-xs transition ${
                            checked ? 'border-primary/40 bg-primary/5' : 'border-border bg-muted/20'
                          } ${isLockedRole ? 'cursor-not-allowed opacity-80' : 'cursor-pointer hover:bg-muted/40'}`}
                        >
                          <input
                            type="checkbox"
                            className="mt-0.5"
                            disabled={isLockedRole}
                            checked={checked}
                            onChange={() => togglePermission(perm.key)}
                          />
                          <span>
                            <span className="block font-medium text-foreground">{perm.label}</span>
                            <span className="block text-[11px] text-muted-foreground">
                              {perm.description}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      ) : null}

      {activeTab === 'users' ? (
        <div className="space-y-3">
          <div className="flex justify-end">
            <Button size="sm" onClick={openCreateUser}>
              <Plus />
              Tambah Pengguna
            </Button>
          </div>

          <div className="dms-table-wrapper rounded-lg border border-border bg-card shadow-xs">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-border bg-muted/90 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3.5 py-2.5">Nama</th>
                  <th className="px-3.5 py-2.5">Email</th>
                  <th className="px-3.5 py-2.5">No. HP</th>
                  <th className="px-3.5 py-2.5">Role</th>
                  <th className="px-3.5 py-2.5">Status</th>
                  <th className="px-3.5 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(usersQuery.data?.items ?? []).map((u) => (
                  <tr key={u.id} className="hover:bg-muted/40">
                    <td className="px-3.5 py-2.5 font-medium text-foreground">{u.name}</td>
                    <td className="px-3.5 py-2.5 text-muted-foreground">{u.email}</td>
                    <td className="px-3.5 py-2.5 text-muted-foreground">{u.phone ?? '-'}</td>
                    <td className="px-3.5 py-2.5">
                      <Badge
                        tone={
                          u.role === USER_ROLE.Superadmin
                            ? 'info'
                            : u.role === USER_ROLE.Pimpinan
                              ? 'success'
                              : 'neutral'
                        }
                      >
                        {u.role}
                      </Badge>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <Badge tone={u.isActive ? 'success' : 'danger'}>
                        {u.isActive ? 'Aktif' : 'Nonaktif'}
                      </Badge>
                    </td>
                    <td className="px-3.5 py-2.5 text-right">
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
        </div>
      ) : null}

      {activeTab === 'store' ? (
        <Card className="max-w-2xl p-4">
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              saveSettingsMutation.mutate();
            }}
            className="space-y-3"
          >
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
            <div className="grid gap-3 sm:grid-cols-2">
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
            <div className="grid gap-3 sm:grid-cols-2">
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
            <div className="flex justify-end pt-2">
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
          <label className="flex items-center gap-2 text-xs text-foreground">
            <input
              type="checkbox"
              checked={userActive}
              onChange={(e) => setUserActive(e.target.checked)}
            />
            <span>Akun Aktif (Boleh Login)</span>
          </label>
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
