import {
  Calendar,
  Clock,
  ExternalLink,
  Flag,
  FolderGit2,
  Lock,
  MailPlus,
  MapPin,
  Share2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";

import { ReportModal, UserReviewsSection } from "@/features/admin";
import { InviteContributorModal } from "@/features/applications";
import { useAuthStore } from "@/features/auth";
import {
  fetchPublicProfile,
  SKILL_CATEGORY_LABELS,
  useDocumentMeta,
  type PublicProfile,
  type SkillCategory,
  type UserSkill,
} from "@/features/profile";
import { Avatar } from "@/shared/components/ui/Avatar";
import { Badge, SkillChip, StatusPill, type SemanticStatus } from "@/shared/components/ui/Badge";
import { Button } from "@/shared/components/ui/Button";
import { Card } from "@/shared/components/ui/Card";
import { EmptyState, InlineAlert } from "@/shared/components/ui/Feedback";
import { Tabs } from "@/shared/components/ui/Navigation";
import { Skeleton, SkeletonCard } from "@/shared/components/ui/Skeleton";
import { MarketingLayout } from "@/shared/layouts/MarketingLayout";

export function PublicProfilePage() {
  const { username = "" } = useParams<{ username: string }>();
  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.user);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [reportUserOpen, setReportUserOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    fetchPublicProfile(username)
      .then((data) => {
        if (!cancelled) setProfile(data);
      })
      .catch(() => {
        if (!cancelled) setNotFound(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [username]);

  useDocumentMeta({
    title: profile
      ? `${profile.full_name} (@${profile.username}) — CreatorConnect`
      : "Creator Profile — CreatorConnect",
    description:
      profile?.headline ??
      profile?.bio ??
      "Explore creator skills, portfolio projects, and availability on CreatorConnect.",
    imageUrl: profile?.avatar_url,
  });

  const skillsByCategory = useMemo(() => {
    if (!profile) return [];
    const grouped = new Map<string, UserSkill[]>();
    for (const s of profile.skills) {
      const list = grouped.get(s.category) ?? [];
      list.push(s);
      grouped.set(s.category, list);
    }
    return Array.from(grouped.entries());
  }, [profile]);

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Profile URL copied to clipboard.");
    } catch {
      toast.info(`Share link: /u/${profile?.username ?? username}`);
    }
  };

  if (loading) {
    return (
      <MarketingLayout>
        <div className="mx-auto max-w-5xl space-y-6 px-4 py-12 sm:px-6">
          <Skeleton className="h-28 w-full rounded-[20px]" />
          <SkeletonCard />
        </div>
      </MarketingLayout>
    );
  }

  if (notFound || !profile) {
    return (
      <MarketingLayout>
        <div className="mx-auto max-w-2xl px-4 py-16">
          <EmptyState
            title="Creator profile not found"
            description="This handle does not exist or is currently unavailable."
            actionLabel="Browse people directory"
            onAction={() => navigate("/people")}
          />
        </div>
      </MarketingLayout>
    );
  }

  const isOwnProfile = currentUser?.profile.username === profile.username;

  return (
    <MarketingLayout>
      <div className="mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6">
        {profile.is_limited_preview ? (
          <InlineAlert
            tone="info"
            title="Limited visitor preview"
            description="Sign in to view full external links, complete portfolio details, and collaboration history."
            action={
              <Button asChild size="sm" variant="primary">
                <Link to="/login">Sign in</Link>
              </Button>
            }
          />
        ) : null}

        <Card className="space-y-6 p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="flex items-start gap-5">
              <Avatar name={profile.full_name} src={profile.avatar_url} size="lg" />
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                    {profile.full_name}
                  </h1>
                  <Badge tone={profile.open_to_collaborate ? "lime" : "neutral"}>
                    {profile.open_to_collaborate ? "Open to collaborate" : "Unavailable"}
                  </Badge>
                </div>
                <p className="font-mono text-sm text-text-muted">@{profile.username}</p>
                {profile.headline ? (
                  <p className="max-w-2xl text-base text-text-secondary">{profile.headline}</p>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleCopyShareLink()}
              >
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                Share
              </Button>
              {isOwnProfile ? (
                <Button asChild variant="primary" size="sm">
                  <Link to="/settings/profile">Edit profile</Link>
                </Button>
              ) : currentUser?.is_verified && profile.open_to_collaborate && profile.user_id ? (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => setInviteOpen(true)}
                >
                  <MailPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  Invite to project
                </Button>
              ) : null}
              {!isOwnProfile && currentUser && profile.user_id ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setReportUserOpen(true)}
                >
                  <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                  Report
                </Button>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 border-t border-border pt-4 font-mono text-xs text-text-muted">
            {profile.location ? (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                {profile.location}
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              {profile.availability_hours_per_week} hrs/wk
            </span>
            <Badge tone="outline" className="capitalize">
              {profile.experience_level}
            </Badge>
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              Member since {new Date(profile.member_since).toLocaleDateString()}
            </span>
          </div>

          {Object.keys(profile.links).length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {Object.entries(profile.links).map(([label, url]) => (
                <a
                  key={label}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-bg px-3 py-1.5 text-xs font-medium capitalize text-text-primary transition-colors hover:border-accent-text hover:text-accent-text"
                >
                  <span>{label}</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              ))}
            </div>
          ) : null}
        </Card>

        <Tabs
          tabs={[
            {
              id: "about",
              label: "About & Skills",
              content: (
                <div className="space-y-6">
                  {profile.bio ? (
                    <Card className="space-y-2">
                      <h2 className="font-mono text-xs uppercase tracking-wider text-text-muted">
                        Bio
                      </h2>
                      <p className="whitespace-pre-line text-sm leading-relaxed text-text-primary">
                        {profile.bio}
                      </p>
                    </Card>
                  ) : null}

                  <Card className="space-y-5">
                    <h2 className="text-base font-semibold">Skills by category</h2>
                    {skillsByCategory.length === 0 ? (
                      <p className="text-sm text-text-muted">No skills added yet.</p>
                    ) : (
                      <div className="space-y-4">
                        {skillsByCategory.map(([cat, list]) => (
                          <div key={cat} className="space-y-2">
                            <p className="font-mono text-xs uppercase tracking-wider text-text-muted">
                              {SKILL_CATEGORY_LABELS[cat as SkillCategory] ?? cat}
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {list.map((skill) => (
                                <SkillChip
                                  key={skill.id}
                                  name={skill.name}
                                  proficiency={skill.proficiency}
                                />
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>

                  {profile.interests.length > 0 ? (
                    <Card className="space-y-3">
                      <h2 className="font-mono text-xs uppercase tracking-wider text-text-muted">
                        Interests
                      </h2>
                      <div className="flex flex-wrap gap-1.5">
                        {profile.interests.map((tag) => (
                          <Badge key={tag} tone="neutral">
                            {tag}
                          </Badge>
                        ))}
                      </div>
                    </Card>
                  ) : null}
                </div>
              ),
            },
            {
              id: "portfolio",
              label: `Portfolio (${profile.portfolio_items.length})`,
              content:
                profile.portfolio_items.length === 0 ? (
                  <EmptyState
                    title="No portfolio items showcased yet"
                    description="Completed work and personal artifacts appear here once added."
                  />
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {profile.portfolio_items.map((item) => (
                      <Card key={item.id} className="flex flex-col justify-between gap-4">
                        <div className="space-y-3">
                          {item.image_urls[0] ? (
                            <img
                              src={item.image_urls[0]}
                              alt={item.title}
                              className="h-40 w-full rounded-lg border border-border object-cover"
                            />
                          ) : null}
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-base font-semibold text-text-primary">
                              {item.title}
                            </h3>
                            {item.linked_project_id ? (
                              <Badge tone="lime">Platform Build</Badge>
                            ) : null}
                          </div>
                          {item.description ? (
                            <p className="text-sm text-text-secondary">{item.description}</p>
                          ) : null}
                          {item.tags.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {item.tags.map((t) => (
                                <SkillChip key={t} name={t} />
                              ))}
                            </div>
                          ) : null}
                        </div>

                        {profile.is_limited_preview ? (
                          <p className="flex items-center gap-1.5 font-mono text-xs text-text-muted">
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            Sign in to open portfolio URLs
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-3 border-t border-border pt-3 text-xs font-medium">
                            {item.project_url ? (
                              <a
                                href={item.project_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-accent-text hover:underline"
                              >
                                Live project
                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                              </a>
                            ) : null}
                            {item.repository_url ? (
                              <a
                                href={item.repository_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-text-secondary hover:text-text-primary hover:underline"
                              >
                                <FolderGit2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Source code
                              </a>
                            ) : null}
                          </div>
                        )}
                      </Card>
                    ))}
                  </div>
                ),
            },
            {
              id: "projects",
              label: `Projects (${profile.projects.length})`,
              content:
                profile.projects.length === 0 ? (
                  <EmptyState
                    title="No public project collaborations yet"
                    description="Owned and contributed public projects appear here."
                  />
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {profile.projects.map((proj) => (
                      <Card key={proj.id} className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <StatusPill status={proj.status as SemanticStatus} />
                          <Badge tone="outline">{proj.is_owner ? "Owner" : "Contributor"}</Badge>
                        </div>
                        <h3 className="text-base font-semibold text-text-primary">{proj.title}</h3>
                        <p className="text-sm text-text-secondary">{proj.summary}</p>
                        <p className="font-mono text-xs text-text-muted">{proj.category}</p>
                      </Card>
                    ))}
                  </div>
                ),
            },
            {
              id: "reviews",
              label: `Reviews (${profile.review_count})`,
              content: <UserReviewsSection username={profile.username} />,
            },
          ]}
        />
      </div>

      {profile.user_id ? (
        <InviteContributorModal
          open={inviteOpen}
          onOpenChange={setInviteOpen}
          candidate={{
            userId: profile.user_id,
            fullName: profile.full_name,
            username: profile.username,
            headline: profile.headline,
          }}
        />
      ) : null}
      {profile.user_id && !isOwnProfile ? (
        <ReportModal
          open={reportUserOpen}
          onOpenChange={setReportUserOpen}
          targetType="user"
          targetId={profile.user_id}
          targetLabel={profile.full_name}
        />
      ) : null}
    </MarketingLayout>
  );
}

export default PublicProfilePage;
