"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { createHousehold, joinHousehold } from "../actions";

export function OnboardingForms() {
  const [createState, createAction, creating] = useActionState(createHousehold, undefined);
  const [joinState, joinAction, joining] = useActionState(joinHousehold, undefined);

  return (
    <Card>
      <CardContent>
        <Tabs defaultValue="create">
          <TabsList className="mb-4 w-full">
            <TabsTrigger value="create">Create new</TabsTrigger>
            <TabsTrigger value="join">Join with code</TabsTrigger>
          </TabsList>
          <TabsContent value="create">
            <form action={createAction} className="space-y-4">
              <Field name="display_name" label="Your name" placeholder="e.g. Aisyah" />
              <Field name="name" label="Household name" placeholder="e.g. Rumah Kami" />
              {createState?.error && <p className="text-destructive text-sm">{createState.error}</p>}
              <Button className="w-full" disabled={creating}>Create household</Button>
            </form>
          </TabsContent>
          <TabsContent value="join">
            <form action={joinAction} className="space-y-4">
              <Field name="display_name" label="Your name" placeholder="e.g. Aisyah" />
              <Field name="code" label="Invite code" placeholder="8 characters" upper />
              {joinState?.error && <p className="text-destructive text-sm">{joinState.error}</p>}
              <Button className="w-full" disabled={joining}>Join household</Button>
            </form>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}

function Field({ name, label, placeholder, upper }: { name: string; label: string; placeholder: string; upper?: boolean }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} required placeholder={placeholder}
        className={cn(upper && "uppercase tracking-widest")} />
    </div>
  );
}
