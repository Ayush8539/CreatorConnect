import { ArrowLeft, Mail, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";

import { useDocumentMeta } from "@/features/profile";
import { Button } from "@/shared/components/ui/Button";
import { Card } from "@/shared/components/ui/Card";
import { FacetedPageBanner } from "@/shared/components/ui/FacetedPageBanner";
import { Input, Textarea } from "@/shared/components/ui/Inputs";
import { MarketingLayout } from "@/shared/layouts/MarketingLayout";

function StaticShell({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  useDocumentMeta({ title: `${title} — CreatorConnect`, description });

  return (
    <MarketingLayout>
      <article className="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:px-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-text-secondary hover:text-text-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to home
        </Link>
        <FacetedPageBanner
          eyebrow={eyebrow}
          title={title}
          description={description}
          variantKey={title}
        />
        <div className="space-y-4 text-sm leading-relaxed text-text-secondary">{children}</div>
      </article>
    </MarketingLayout>
  );
}

export function TermsPage() {
  return (
    <StaticShell
      eyebrow="Legal"
      title="Terms of Service"
      description="Platform guidelines and expectations for collaborating on CreatorConnect."
    >
      <Card className="space-y-3">
        <h2 className="text-base font-semibold text-text-primary">1. Respectful collaboration</h2>
        <p>
          Members must not post spam, harassment, impersonation attempts, or misleading project
          listings. Our moderation team may hide content or deactivate accounts that violate these
          guidelines.
        </p>
      </Card>
      <Card className="space-y-3">
        <h2 className="text-base font-semibold text-text-primary">2. Ownership of your work</h2>
        <p>
          You retain full ownership of your profile, portfolio entries, project descriptions, and
          collaborative contributions created inside workspaces.
        </p>
      </Card>
      <Card className="space-y-3">
        <h2 className="text-base font-semibold text-text-primary">3. Peer reviews &amp; safety</h2>
        <p>
          Post-completion reviews are meant to reflect real collaboration experiences on completed
          projects. Abusive reviews may be reported and hidden after moderator review.
        </p>
      </Card>
    </StaticShell>
  );
}

export function PrivacyPage() {
  return (
    <StaticShell
      eyebrow="Legal"
      title="Privacy Policy"
      description="How CreatorConnect handles your account data, cookies, and workspace privacy."
    >
      <Card className="space-y-3">
        <h2 className="text-base font-semibold text-text-primary">Essential cookies only</h2>
        <p>
          CreatorConnect uses HTTP-only session cookies strictly to keep you signed in securely. We
          do not sell your data or run third-party advertising trackers.
        </p>
      </Card>
      <Card className="space-y-3">
        <h2 className="text-base font-semibold text-text-primary">Private team workspaces</h2>
        <p>
          Project tasks, milestones, discussions, and files inside workspaces are accessible only to
          active project members. Public profiles display only fields you publish.
        </p>
      </Card>
      <Card className="space-y-3">
        <h2 className="text-base font-semibold text-text-primary">Account deletion</h2>
        <p>
          You can schedule account deletion anytime from{" "}
          <Link to="/settings/security" className="text-accent-text hover:underline">
            Account &amp; Security
          </Link>
          . Once the cooling-off period elapses, personal details are permanently anonymized.
        </p>
      </Card>
    </StaticShell>
  );
}

export function AboutPage() {
  return (
    <StaticShell
      eyebrow="About"
      title="About CreatorConnect"
      description="Connecting people who want to build projects together."
    >
      <Card className="space-y-3">
        <h2 className="text-base font-semibold text-text-primary">Why we built this</h2>
        <p>
          Most side projects stall before the first commit because finding people with the right
          skills and time happens across scattered chats. CreatorConnect puts project posts, open
          roles, applications, and team workspaces in one place.
        </p>
      </Card>
      <Card className="space-y-3">
        <div className="flex items-center gap-2 text-text-primary">
          <ShieldCheck className="h-4 w-4 text-accent-text" aria-hidden="true" />
          <h2 className="text-base font-semibold">Clear expectations upfront</h2>
        </div>
        <p>
          Every project lists the roles it needs, required skills, and expected weekly hours—so both
          owners and applicants know what they&apos;re signing up for before joining.
        </p>
      </Card>
    </StaticShell>
  );
}

export function ContactPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !message.trim()) return;
    setSent(true);
    toast.success("Thanks for reaching out! Our team will follow up shortly.");
  };

  return (
    <StaticShell
      eyebrow="Support"
      title="Contact Us"
      description="Questions, feedback, or safety concerns? Drop us a short note."
    >
      <Card className="space-y-4">
        <div className="flex items-center gap-2 text-sm text-text-primary">
          <Mail className="h-4 w-4 text-accent-text" aria-hidden="true" />
          <span className="font-medium">support@creatorconnect.local</span>
        </div>

        {sent ? (
          <div className="rounded-lg border border-border bg-accent-soft p-4 text-sm text-accent-text">
            Message saved locally in preview mode. Thanks for writing in, {name || "there"}.
          </div>
        ) : (
          <form className="space-y-4" onSubmit={handleSubmit}>
            <Input
              label="Your name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Maya Patel"
              required
            />
            <Input
              label="Email address"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="maya@example.com"
              required
            />
            <Textarea
              label="How can we help?"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={4}
              placeholder="Tell us about your project, bug report, or idea..."
              required
            />
            <Button type="submit" size="sm">
              Send message
            </Button>
          </form>
        )}
      </Card>
    </StaticShell>
  );
}
