import { useState } from 'react';
import { Check, Plus, Users } from 'lucide-react';
import { useFinance } from '@/lib/finance/store';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export function ProfileSwitcher() {
  const f = useFinance();
  const [open, setOpen] = useState(false);
  return <>
    <Button variant="outline" className="w-full" onClick={() => setOpen(true)}><Users /> Switch profile</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-[92vw] sm:max-w-md">
        <DialogHeader><DialogTitle>Profiles on this device</DialogTitle><DialogDescription>Each profile has its own spending, preferences, and local lock.</DialogDescription></DialogHeader>
        <div className="space-y-2">{f.profiles.map(profile => <Button key={profile.id} variant="outline" className="h-auto w-full justify-start py-3" onClick={() => { f.switchProfile(profile.id); setOpen(false); }}>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-secondary text-secondary-foreground">{profile.name.slice(0, 2).toUpperCase()}</span>
          <span className="min-w-0 flex-1 text-left"><span className="block truncate font-semibold">{profile.name}</span><span className="block truncate text-xs text-muted-foreground">{profile.email}</span></span>
          {profile.id === f.profileId && <Check className="text-primary" />}
        </Button>)}</div>
        <Button onClick={() => { setOpen(false); f.beginProfile(); }}><Plus /> Add profile</Button>
        <p className="text-xs text-muted-foreground">Frontend demo — no online accounts or email verification.</p>
      </DialogContent>
    </Dialog>
  </>;
}
