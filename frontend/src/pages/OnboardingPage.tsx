import { ArrowLeft, ArrowRight, CheckCircle2, Rocket, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { useAuthStore } from "@/features/auth";
import {
  CompletenessRing,
  fetchMyProfile,
  replaceMySkills,
  searchSkillsCatalog,
  SkillsEditor,
  SUGGESTED_INTERESTS,
  updateOnboarding,
  uploadAvatar,
  type CollaborationGoal,
  type EditableUserSkill,
  type ExperienceLevel,
  type MyProfile,
  type SkillCatalogItem,
} from "@/features/profile";
import { Logo } from "@/shared/components/Logo";
import { Avatar } from "@/shared/components/ui/Avatar";
import { Button } from "@/shared/components/ui/Button";
import { Card } from "@/shared/components/ui/Card";
import { InlineAlert } from "@/shared/components/ui/Feedback";
import { FileUpload } from "@/shared/components/ui/FileUpload";
import { Input, SliderField, SwitchField } from "@/shared/components/ui/Inputs";
import { Stepper } from "@/shared/components/ui/Navigation";
import { Skeleton, SkeletonCard } from "@/shared/components/ui/Skeleton";
import { cn } from "@/shared/lib/cn";

const WIZARD_STEPS = ["Basics", "Skills", "Availability", "Goal", "Done"];

const GOALS: { id: CollaborationGoal; title: string; subtitle: string; icon: typeof Rocket }[] = [
  {
    id: "find_projects",
    title: "Find projects to join",
    subtitle: "Discover active builds with open roles matching your skills.",
    icon: Rocket,
  },
  {
    id: "find_teammates",
    title: "Find teammates for my idea",
    subtitle: "Define clear roles and assemble reliable collaborators.",
    icon: Users,
  },
  {
    id: "both",
    title: "Both",
    subtitle: "Pitch your own ideas while contributing to other teams.",
    icon: CheckCircle2,
  },
];

export function OnboardingPage() {
  const navigate = useNavigate();
  const refreshAuthUser = useAuthStore((s) => s.refreshUser);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [catalog, setCatalog] = useState<SkillCatalogItem[]>([]);
  const [step, setStep] = useState(1);

  // Step 1
  const [fullName, setFullName] = useState("");
  const [headline, setHeadline] = useState("");
  const [location, setLocation] = useState("");

  // Step 2
  const [skills, setSkills] = useState<EditableUserSkill[]>([]);

  // Step 3
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>("beginner");
  const [availabilityHours, setAvailabilityHours] = useState(10);
  const [openToCollaborate, setOpenToCollaborate] = useState(true);
  const [interests, setInterests] = useState<string[]>([]);
  const [customInterest, setCustomInterest] = useState("");

  // Step 4
  const [goal, setGoal] = useState<CollaborationGoal>("both");

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchMyProfile(), searchSkillsCatalog()])
      .then(([prof, cat]) => {
        if (cancelled) return;
        setProfile(prof);
        setCatalog(cat.items);
        setStep(Math.min(5, Math.max(1, prof.onboarding_step || 1)));
        setFullName(prof.full_name);
        setHeadline(prof.headline ?? "");
        setLocation(prof.location ?? "");
        setSkills(
          prof.skills.map((s) => ({
            skill_id: s.skill_id,
            name: s.name,
            category: s.category,
            proficiency: s.proficiency,
            years_experience: Number(s.years_experience),
          })),
        );
        setExperienceLevel(prof.experience_level);
        setAvailabilityHours(prof.availability_hours_per_week);
        setOpenToCollaborate(prof.open_to_collaborate);
        setInterests(prof.interests);
        if (prof.collaboration_goal) setGoal(prof.collaboration_goal);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load onboarding.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleAvatarUpload = async (file: File | null) => {
    if (!file) return;
    setSaving(true);
    try {
      const uploaded = await uploadAvatar(file);
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              avatar_url: uploaded.url,
              profile_completeness: uploaded.profile_completeness ?? prev.profile_completeness,
            }
          : prev,
      );
      await refreshAuthUser();
      toast.success("Avatar uploaded.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to upload avatar.");
    } finally {
      setSaving(false);
    }
  };

  const toggleInterest = (label: string) => {
    setInterests((prev) => {
      if (prev.some((item) => item.toLowerCase() === label.toLowerCase())) {
        return prev.filter((item) => item.toLowerCase() !== label.toLowerCase());
      }
      if (prev.length >= 10) return prev;
      return [...prev, label];
    });
  };

  const addCustomInterest = () => {
    const clean = customInterest.trim();
    if (!clean || interests.length >= 10) return;
    if (!interests.some((item) => item.toLowerCase() === clean.toLowerCase())) {
      setInterests((prev) => [...prev, clean.slice(0, 40)]);
    }
    setCustomInterest("");
  };

  const handleSkipForNow = async () => {
    setSaving(true);
    try {
      await updateOnboarding({ onboarding_step: step, completed: false });
      navigate("/dashboard", { replace: true });
    } catch {
      navigate("/dashboard", { replace: true });
    } finally {
      setSaving(false);
    }
  };

  const handleNextStep = async () => {
    setError(null);
    setSaving(true);
    try {
      let nextProf: MyProfile;
      if (step === 1) {
        if (fullName.trim().length < 2) {
          setError("Please enter your full name (minimum 2 characters).");
          setSaving(false);
          return;
        }
        nextProf = await updateOnboarding({
          full_name: fullName.trim(),
          headline: headline.trim() || null,
          location: location.trim() || null,
          onboarding_step: 2,
        });
      } else if (step === 2) {
        await replaceMySkills(
          skills.map((s) => ({
            skill_id: s.skill_id,
            proficiency: s.proficiency,
            years_experience: s.years_experience,
          })),
        );
        nextProf = await updateOnboarding({ onboarding_step: 3 });
      } else if (step === 3) {
        nextProf = await updateOnboarding({
          experience_level: experienceLevel,
          availability_hours_per_week: availabilityHours,
          open_to_collaborate: openToCollaborate,
          interests,
          onboarding_step: 4,
        });
      } else {
        nextProf = await updateOnboarding({
          collaboration_goal: goal,
          onboarding_step: 5,
          completed: true,
        });
      }

      setProfile(nextProf);
      setStep((s) => Math.min(5, s + 1));
      await refreshAuthUser();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save step.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-12">
        <Skeleton className="h-8 w-44" />
        <SkeletonCard />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg px-4 py-8 text-text-primary sm:px-6">
      <div className="mx-auto max-w-3xl space-y-8">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
          <Link to="/dashboard" aria-label="CreatorConnect">
            <Logo />
          </Link>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            loading={saving}
            onClick={() => void handleSkipForNow()}
          >
            Skip for now
          </Button>
        </header>

        <Stepper steps={WIZARD_STEPS} currentStep={step - 1} />

        {error ? <InlineAlert tone="danger" title={error} /> : null}

        <Card className="space-y-6 p-6 sm:p-8">
          {step === 1 ? (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-bold tracking-tight">Tell creators who you are</h1>
                <p className="mt-1 text-sm text-text-secondary">
                  Step 1 of 4 · Basics save immediately as you go.
                </p>
              </div>

              <div className="flex items-center gap-4">
                <Avatar name={fullName || "Creator"} src={profile?.avatar_url} size="lg" />
                <div className="flex-1">
                  <FileUpload
                    label="Square profile avatar (optional)"
                    cropSquare={true}
                    onFileSelect={(file) => void handleAvatarUpload(file)}
                  />
                </div>
              </div>

              <Input
                label="Full name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />

              <Input
                label="Headline"
                placeholder="Full-stack developer who loves weekend hackathons"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                hint="Up to 100 characters shown on people cards."
              />

              <Input
                label="Location"
                placeholder="Bengaluru, IN · Remote"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </div>
          ) : null}

          {step === 2 ? (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-bold tracking-tight">Pick your skills</h1>
                <p className="mt-1 text-sm text-text-secondary">
                  Filter by category, select skills, and set proficiency from Learning to Expert.
                </p>
              </div>

              <SkillsEditor catalog={catalog} value={skills} onChange={setSkills} />
            </div>
          ) : null}

          {step === 3 ? (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold tracking-tight">Interests &amp; availability</h1>
                <p className="mt-1 text-sm text-text-secondary">
                  Help project leads understand when and what you enjoy building.
                </p>
              </div>

              <div className="space-y-2">
                <span className="block text-sm font-medium">Experience level</span>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  {(["beginner", "intermediate", "advanced"] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setExperienceLevel(lvl)}
                      className={cn(
                        "rounded-xl border px-4 py-3 text-left text-sm capitalize transition-colors",
                        experienceLevel === lvl
                          ? "border-accent bg-accent-soft font-semibold text-accent-text"
                          : "border-border bg-surface text-text-secondary hover:border-border-strong",
                      )}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              <SliderField
                label="Weekly availability"
                value={availabilityHours}
                min={1}
                max={40}
                unit=" hrs/wk"
                onChange={setAvailabilityHours}
              />

              <SwitchField
                label="Open to collaborate"
                description="Show your profile in the people directory and allow invitations."
                checked={openToCollaborate}
                onCheckedChange={setOpenToCollaborate}
              />

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Project interests (up to 10)</span>
                  <span className="font-mono text-xs text-text-muted">{interests.length}/10</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SUGGESTED_INTERESTS.map((item) => {
                    const selected = interests.some((x) => x.toLowerCase() === item.toLowerCase());
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => toggleInterest(item)}
                        className={cn(
                          "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                          selected
                            ? "border-accent bg-accent text-accent-fg"
                            : "border-border bg-surface text-text-secondary",
                        )}
                      >
                        {item}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-2">
                  <Input
                    placeholder="Add custom interest..."
                    value={customInterest}
                    onChange={(e) => setCustomInterest(e.target.value)}
                  />
                  <Button type="button" variant="secondary" onClick={addCustomInterest}>
                    Add
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          {step === 4 ? (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-bold tracking-tight">What brings you here first?</h1>
                <p className="mt-1 text-sm text-text-secondary">
                  You can always do both anytime — this simply tailors your starting links.
                </p>
              </div>

              <div className="grid gap-3">
                {GOALS.map((item) => {
                  const Icon = item.icon;
                  const active = goal === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setGoal(item.id)}
                      className={cn(
                        "flex items-start gap-4 rounded-xl border p-4 text-left transition-colors",
                        active
                          ? "border-accent bg-accent-soft"
                          : "border-border bg-surface hover:border-border-strong",
                      )}
                    >
                      <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-muted text-accent-text">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div>
                        <p className="font-semibold text-text-primary">{item.title}</p>
                        <p className="mt-0.5 text-sm text-text-secondary">{item.subtitle}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {step === 5 ? (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold tracking-tight">You&apos;re ready to build</h1>
                <p className="mt-1 text-sm text-text-secondary">
                  Your profile is live and shareable at{" "}
                  <Link
                    to={`/u/${profile?.username ?? ""}`}
                    className="font-mono text-accent-text hover:underline"
                  >
                    /u/{profile?.username}
                  </Link>
                  .
                </p>
              </div>

              {profile ? (
                <CompletenessRing
                  score={profile.profile_completeness}
                  nextSteps={profile.completeness_next_steps}
                />
              ) : null}

              <div className="flex flex-wrap gap-3 pt-2">
                <Button asChild variant="primary">
                  <Link to="/settings/profile">Add portfolio &amp; links</Link>
                </Button>
                <Button asChild variant="secondary">
                  <Link to={`/u/${profile?.username ?? ""}`}>View public profile</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link to="/people">Browse people</Link>
                </Button>
                <Button asChild variant="ghost">
                  <Link to="/dashboard">Go to dashboard</Link>
                </Button>
              </div>
            </div>
          ) : null}

          {step < 5 ? (
            <div className="flex items-center justify-between border-t border-border pt-5">
              <Button
                type="button"
                variant="secondary"
                disabled={step <= 1 || saving}
                onClick={() => setStep((s) => Math.max(1, s - 1))}
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back
              </Button>
              <Button
                type="button"
                variant="primary"
                loading={saving}
                onClick={() => void handleNextStep()}
              >
                {step === 4 ? "Finish setup" : "Save & continue"}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          ) : null}
        </Card>
      </div>
    </div>
  );
}

export default OnboardingPage;
