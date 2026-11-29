"use client";

import { useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../../../../convex/_generated/api";
import type { Id } from "../../../../../convex/_generated/dataModel";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LoadingSkeleton } from "@/components/loading-skeleton";

const ROLES = ["Requester", "Agent", "TeamLead", "Admin"] as const;
type Role = (typeof ROLES)[number];
const ROLE_LABELS: Record<Role, string> = { Requester: "Requester", Agent: "Agent", TeamLead: "Team Lead", Admin: "Admin" };

export default function TeamPage() {
  const user = useQuery(api.users.getCurrentUser);
  const people = useQuery(api.users.listWithRoles, user === undefined ? "skip" : {});
  const setRole = useMutation(api.users.setRole);
  const [error, setError] = useState<string | null>(null);

  if (user === undefined || people === undefined) return <LoadingSkeleton type="table" />;
  if (user?.role !== "Admin") {
    return <p className="text-sm text-muted-foreground">Only Admins can manage the team.</p>;
  }

  const changeRole = async (userId: Id<"users">, role: Role) => {
    setError(null);
    try {
      await setRole({ userId, role });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not change role");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Team</h1>
        <p className="text-sm text-muted-foreground">
          Everyone who signs up is a Requester and only sees their own tickets. Give support staff a staff role here.
        </p>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Role</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {people.map((p) => (
              <TableRow key={p._id}>
                <TableCell className="font-medium">{p.name}</TableCell>
                <TableCell>{p.email}</TableCell>
                <TableCell>
                  {p.isMe ? (
                    <Badge variant="outline">{ROLE_LABELS[p.role]} (you)</Badge>
                  ) : (
                    <select
                      aria-label={`Role for ${p.name}`}
                      className="h-8 rounded-md border bg-background px-2 text-sm"
                      value={p.role}
                      onChange={(e) => changeRole(p._id, e.target.value as Role)}
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                      ))}
                    </select>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
