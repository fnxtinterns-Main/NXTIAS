"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import DeckShell from "@/components/DeckShell";
import { deckFetch } from "@/lib/client-fetch";
import type { AuditLogEntry, PublicUser } from "@/lib/types";

export default function AdminDashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [form, setForm] = useState({ username: "", email: "", fullName: "", role: "student", password: "" });
  const [statusMsg, setStatusMsg] = useState("");

  useEffect(() => {
    deckFetch("/api/manage/users")
      .then(async (res) => {
        if (res.status === 401) {
          router.replace("/login?next=/manage/dashboard");
          return null;
        }
        const data = await res.json();
        if (res.status === 403) {
          router.replace(data.redirect_to || "/login");
          return null;
        }
        return data;
      })
      .then((data) => {
        if (data) {
          setUser(data.user);
          setUsers(data.users || []);
          setLogs(data.auditLogs || []);
        }
      });
  }, [router]);

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg("");
    const res = await deckFetch("/api/manage/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await res.json();
    if (res.ok && data.user) {
      setUsers((prev) => [...prev, data.user]);
      setForm({ username: "", email: "", fullName: "", role: "student", password: "" });
      setStatusMsg(`Created ${data.user.role} account for ${data.user.username}. Password hashed with bcrypt.`);
    } else {
      setStatusMsg(data.error || "Unable to create user.");
    }
  };

  if (!user) {
    return <div className="p-10 text-center text-sm text-gray-600">Verifying Admin Deck session...</div>;
  }

  return (
    <DeckShell title="NXT IAS" roleLabel="Admin Deck" expectedRole="admin" username={user.username}>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={createUser} className="lg:col-span-5 bg-white rounded-2xl border-2 border-[#D4AF37]/40 p-6 shadow space-y-3 text-xs">
          <h1 className="text-lg font-black text-[#520d1b] font-serif">Create Student / Teacher Account</h1>
          <p className="text-[11px] text-gray-500">
            Temporary passwords are hashed immediately with bcrypt (12 salt rounds) and never stored or displayed in plaintext.
          </p>
          {statusMsg && <div className="p-2 rounded bg-[#faf7f2] border border-[#D4AF37] font-semibold">{statusMsg}</div>}
          <input
            required
            placeholder="User ID"
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })}
            className="w-full px-3 py-2 rounded border border-gray-300"
          />
          <input
            required
            type="email"
            placeholder="Email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="w-full px-3 py-2 rounded border border-gray-300"
          />
          <input
            required
            placeholder="Full Name"
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            className="w-full px-3 py-2 rounded border border-gray-300"
          />
          <select
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value })}
            className="w-full px-3 py-2 rounded border border-gray-300"
          >
            <option value="student">Student</option>
            <option value="teacher">Teacher</option>
          </select>
          <input
            required
            type="password"
            minLength={8}
            placeholder="Temporary Password (min 8 chars)"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            className="w-full px-3 py-2 rounded border border-gray-300"
          />
          <button type="submit" className="w-full py-2.5 rounded-lg bg-[#520d1b] text-[#D4AF37] font-bold">
            Create Managed Account
          </button>
        </form>

        <div className="lg:col-span-7 space-y-6 text-xs">
          <div className="bg-white rounded-2xl border border-[#D4AF37]/40 p-5 shadow space-y-2">
            <h2 className="text-base font-black text-[#520d1b] font-serif">Managed Accounts ({users.length})</h2>
            {users.map((u) => (
              <div key={u.id} className="flex items-center justify-between p-2 rounded bg-[#faf7f2] border border-gray-200">
                <span>
                  <strong>{u.username}</strong> ({u.email})
                </span>
                <span className="px-2 py-0.5 rounded bg-[#520d1b] text-[#D4AF37] uppercase font-bold text-[10px]">
                  {u.role}
                </span>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-2xl border border-[#D4AF37]/40 p-5 shadow space-y-2">
            <h2 className="text-base font-black text-[#520d1b] font-serif">Recent Security Audit Logs</h2>
            {logs.slice(0, 10).map((l) => (
              <div key={l.id} className="flex items-center justify-between p-2 rounded bg-[#faf7f2] border border-gray-200 font-mono text-[11px]">
                <span>{l.action} • {l.actorUsername}</span>
                <span className="text-gray-500">{l.createdAt.slice(0, 19)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </DeckShell>
  );
}
