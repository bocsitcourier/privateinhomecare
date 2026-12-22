import { useEffect, useState, type FormEvent } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import PasswordInput from "@/components/PasswordInput";
import { useToast } from "@/hooks/use-toast";

export default function AdminEmailCard() {
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");

  useEffect(() => {
    fetch("/api/admin/profile")
      .then((r) => (r.ok ? r.json() : { email: "" }))
      .then((data) => setEmail(data.email))
      .catch(() => {});
  }, []);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const response = await fetch("/api/admin/profile/email", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, currentPassword }),
    }).catch(() => null);
    const data = await response?.json().catch(() => null);
    if (!response?.ok) {
      toast({ variant: "destructive", title: "Error", description: data?.error || "Could not save the email" });
      return;
    }
    setCurrentPassword("");
    toast({ title: "Saved", description: "Admin email updated." });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Admin Email</CardTitle>
        <CardDescription>Used for "Sign in with Google" and password reset links.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={save} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="admin-email">Email</Label>
            <Input id="admin-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="admin-email-password">Current password</Label>
            <PasswordInput id="admin-email-password" required autoComplete="current-password"
              value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
          </div>
          <Button type="submit">Save email</Button>
        </form>
      </CardContent>
    </Card>
  );
}
