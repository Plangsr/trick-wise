-- TrickWise — PostgreSQL 17 / Supabase Schema
-- Idempotent migration script. Safe to re-run without destructive resets.
-- Architecture: Server API Proxy (service_role) with RLS enabled on every table
-- and all direct anon/authenticated table access revoked.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. Helper Functions (search_path locked)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 2. Tables (16 core tables)
-- ============================================================================

-- 2.1 profiles (strictly NO email column — email stays private in auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL CHECK (char_length(trim(display_name)) BETWEEN 1 AND 80),
  avatar_url text,
  bio text NOT NULL DEFAULT '' CHECK (char_length(bio) <= 500),
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'sub_admin', 'admin')),
  is_banned boolean NOT NULL DEFAULT false,
  suspended_until timestamptz,
  suspend_reason text CHECK (suspend_reason IS NULL OR char_length(suspend_reason) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.2 categories
CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  name_th text NOT NULL CHECK (char_length(trim(name_th)) BETWEEN 1 AND 80),
  name_en text,
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 400),
  icon_name text NOT NULL DEFAULT 'Layers' CHECK (char_length(icon_name) BETWEEN 1 AND 40),
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.3 topics
CREATE TABLE IF NOT EXISTS public.topics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  title_th text NOT NULL CHECK (char_length(trim(title_th)) BETWEEN 2 AND 120),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 500),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('approved', 'pending', 'merged', 'rejected')),
  merged_into_id uuid REFERENCES public.topics(id) ON DELETE SET NULL,
  proposed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT topics_no_self_merge CHECK (merged_into_id IS NULL OR merged_into_id <> id)
);

-- 2.4 niche_tags
CREATE TABLE IF NOT EXISTS public.niche_tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  label_th text NOT NULL CHECK (char_length(trim(label_th)) BETWEEN 1 AND 60),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 300),
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2.5 posts
CREATE TABLE IF NOT EXISTS public.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id uuid NOT NULL REFERENCES public.topics(id) ON DELETE RESTRICT,
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  author_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 4 AND 140),
  summary text NOT NULL CHECK (char_length(trim(summary)) BETWEEN 10 AND 400),
  steps_markdown text NOT NULL CHECK (char_length(trim(steps_markdown)) BETWEEN 20 AND 12000),
  best_for text NOT NULL DEFAULT '' CHECK (char_length(best_for) <= 500),
  limitations text NOT NULL DEFAULT '' CHECK (char_length(limitations) <= 500),
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'hidden', 'removed')),
  moderation_note text CHECK (moderation_note IS NULL OR char_length(moderation_note) <= 500),
  is_demo boolean NOT NULL DEFAULT false,
  demo_seed_stats jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.6 post_images (max 5 images per post enforced by trigger below)
CREATE TABLE IF NOT EXISTS public.post_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  storage_path text NOT NULL CHECK (char_length(trim(storage_path)) BETWEEN 1 AND 500),
  alt_text text NOT NULL DEFAULT '' CHECK (char_length(alt_text) <= 200),
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0 AND sort_order < 5),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2.7 post_niche_tags
CREATE TABLE IF NOT EXISTS public.post_niche_tags (
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  niche_tag_id uuid NOT NULL REFERENCES public.niche_tags(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, niche_tag_id)
);

-- 2.8 post_references
CREATE TABLE IF NOT EXISTS public.post_references (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  ref_type text NOT NULL CHECK (ref_type IN ('research', 'book', 'article', 'experience')),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 300),
  authors text NOT NULL DEFAULT '' CHECK (char_length(authors) <= 300),
  publication_year integer CHECK (publication_year IS NULL OR (publication_year >= 1800 AND publication_year <= 2100)),
  source_name text NOT NULL DEFAULT '' CHECK (char_length(source_name) <= 200),
  url text CHECK (url IS NULL OR char_length(url) <= 600),
  doi text CHECK (doi IS NULL OR char_length(doi) <= 200),
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 500),
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2.9 reviews (one review per user per post)
CREATE TABLE IF NOT EXISTS public.reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  practicality_score smallint NOT NULL CHECK (practicality_score BETWEEN 1 AND 5),
  ease_score smallint NOT NULL CHECK (ease_score BETWEEN 1 AND 5),
  tried_and_worked boolean NOT NULL,
  reviewer_niche_tag_ids uuid[] NOT NULL DEFAULT '{}',
  comment text NOT NULL DEFAULT '' CHECK (char_length(comment) <= 1500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (post_id, user_id)
);

-- 2.10 comments
CREATE TABLE IF NOT EXISTS public.comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  parent_id uuid REFERENCES public.comments(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 2000),
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'hidden', 'removed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.11 expert_applications
CREATE TABLE IF NOT EXISTS public.expert_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  headline text NOT NULL CHECK (char_length(trim(headline)) BETWEEN 4 AND 160),
  credentials_summary text NOT NULL CHECK (char_length(trim(credentials_summary)) BETWEEN 20 AND 3000),
  portfolio_url text CHECK (portfolio_url IS NULL OR char_length(portfolio_url) <= 600),
  evidence_paths text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'revoked')),
  admin_note text CHECK (admin_note IS NULL OR char_length(admin_note) <= 1000),
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.12 expert_domains
CREATE TABLE IF NOT EXISTS public.expert_domains (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  granted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_active boolean NOT NULL DEFAULT true,
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  PRIMARY KEY (user_id, category_id)
);

-- 2.13 expert_notes
CREATE TABLE IF NOT EXISTS public.expert_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  expert_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  note_type text NOT NULL CHECK (note_type IN ('recommended', 'caution', 'citation_issue', 'context')),
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 10 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.14 reports
CREATE TABLE IF NOT EXISTS public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  target_type text NOT NULL CHECK (target_type IN ('post', 'comment', 'review', 'reference')),
  target_id uuid NOT NULL,
  reason text NOT NULL CHECK (char_length(trim(reason)) BETWEEN 2 AND 120),
  details text NOT NULL DEFAULT '' CHECK (char_length(details) <= 1500),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
  resolution_note text CHECK (resolution_note IS NULL OR char_length(resolution_note) <= 1000),
  resolved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.15 site_settings (singleton row id = 1)
CREATE TABLE IF NOT EXISTS public.site_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  site_name text NOT NULL CHECK (char_length(trim(site_name)) BETWEEN 1 AND 80),
  site_tagline text NOT NULL CHECK (char_length(trim(site_tagline)) BETWEEN 1 AND 200),
  announcement_enabled boolean NOT NULL DEFAULT false,
  announcement_text text NOT NULL DEFAULT '' CHECK (char_length(announcement_text) <= 400),
  hero_title text NOT NULL CHECK (char_length(trim(hero_title)) BETWEEN 2 AND 160),
  hero_subtitle text NOT NULL CHECK (char_length(trim(hero_subtitle)) BETWEEN 2 AND 400),
  bayesian_m numeric(6,2) NOT NULL DEFAULT 5.00 CHECK (bayesian_m >= 1 AND bayesian_m <= 100),
  hidden_gem_min_reviews integer NOT NULL DEFAULT 2 CHECK (hidden_gem_min_reviews >= 1 AND hidden_gem_min_reviews <= 100),
  hidden_gem_max_reviews integer NOT NULL DEFAULT 15 CHECK (hidden_gem_max_reviews >= hidden_gem_min_reviews AND hidden_gem_max_reviews <= 500),
  hidden_gem_min_score numeric(4,2) NOT NULL DEFAULT 4.20 CHECK (hidden_gem_min_score >= 1 AND hidden_gem_min_score <= 5),
  allow_new_posts boolean NOT NULL DEFAULT true,
  allow_expert_applications boolean NOT NULL DEFAULT true,
  allow_comments boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.16 admin_audit_logs
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_role text NOT NULL DEFAULT 'admin' CHECK (actor_role IN ('user', 'sub_admin', 'admin')),
  action text NOT NULL CHECK (char_length(trim(action)) BETWEEN 2 AND 120),
  target_type text NOT NULL CHECK (char_length(trim(target_type)) BETWEEN 2 AND 80),
  target_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 3. Indexes
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_topics_category_id ON public.topics (category_id);
CREATE INDEX IF NOT EXISTS idx_topics_status ON public.topics (status);
CREATE INDEX IF NOT EXISTS idx_topics_proposed_by ON public.topics (proposed_by);
CREATE INDEX IF NOT EXISTS idx_topics_merged_into_id ON public.topics (merged_into_id);

CREATE INDEX IF NOT EXISTS idx_posts_category_topic_status_created
  ON public.posts (category_id, topic_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_topic_id ON public.posts (topic_id);
CREATE INDEX IF NOT EXISTS idx_posts_author_id ON public.posts (author_id);
CREATE INDEX IF NOT EXISTS idx_posts_status_created ON public.posts (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_post_images_post_id ON public.post_images (post_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_post_niche_tags_niche_tag_id ON public.post_niche_tags (niche_tag_id);
CREATE INDEX IF NOT EXISTS idx_post_references_post_id ON public.post_references (post_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_post_references_ref_type ON public.post_references (post_id, ref_type);

CREATE INDEX IF NOT EXISTS idx_reviews_post_id ON public.reviews (post_id);
CREATE INDEX IF NOT EXISTS idx_reviews_user_id ON public.reviews (user_id);

CREATE INDEX IF NOT EXISTS idx_comments_post_id ON public.comments (post_id, created_at);
CREATE INDEX IF NOT EXISTS idx_comments_user_id ON public.comments (user_id);
CREATE INDEX IF NOT EXISTS idx_comments_parent_id ON public.comments (parent_id);

CREATE INDEX IF NOT EXISTS idx_expert_applications_user_id ON public.expert_applications (user_id);
CREATE INDEX IF NOT EXISTS idx_expert_applications_category_id ON public.expert_applications (category_id);
CREATE INDEX IF NOT EXISTS idx_expert_applications_status ON public.expert_applications (status);

CREATE INDEX IF NOT EXISTS idx_expert_domains_category_id ON public.expert_domains (category_id);

CREATE INDEX IF NOT EXISTS idx_expert_notes_post_id ON public.expert_notes (post_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_expert_notes_expert_id ON public.expert_notes (expert_id);

CREATE INDEX IF NOT EXISTS idx_reports_status ON public.reports (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_reporter_id ON public.reports (reporter_id);
CREATE INDEX IF NOT EXISTS idx_reports_target ON public.reports (target_type, target_id);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created ON public.admin_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_actor_id ON public.admin_audit_logs (actor_id);

-- ============================================================================
-- 4. Triggers (updated_at, max 5 post images, safe auth user profile sync)
-- ============================================================================

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_categories_updated_at ON public.categories;
CREATE TRIGGER trg_categories_updated_at
  BEFORE UPDATE ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_topics_updated_at ON public.topics;
CREATE TRIGGER trg_topics_updated_at
  BEFORE UPDATE ON public.topics
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_posts_updated_at ON public.posts;
CREATE TRIGGER trg_posts_updated_at
  BEFORE UPDATE ON public.posts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_reviews_updated_at ON public.reviews;
CREATE TRIGGER trg_reviews_updated_at
  BEFORE UPDATE ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_comments_updated_at ON public.comments;
CREATE TRIGGER trg_comments_updated_at
  BEFORE UPDATE ON public.comments
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_expert_applications_updated_at ON public.expert_applications;
CREATE TRIGGER trg_expert_applications_updated_at
  BEFORE UPDATE ON public.expert_applications
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_expert_notes_updated_at ON public.expert_notes;
CREATE TRIGGER trg_expert_notes_updated_at
  BEFORE UPDATE ON public.expert_notes
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_reports_updated_at ON public.reports;
CREATE TRIGGER trg_reports_updated_at
  BEFORE UPDATE ON public.reports
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_site_settings_updated_at ON public.site_settings;
CREATE TRIGGER trg_site_settings_updated_at
  BEFORE UPDATE ON public.site_settings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Enforce maximum 5 images per post safely (row-locks parent post to prevent race conditions)
CREATE OR REPLACE FUNCTION public.enforce_max_post_images()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  existing_count integer;
BEGIN
  PERFORM 1 FROM public.posts WHERE id = NEW.post_id FOR UPDATE;

  SELECT COUNT(*) INTO existing_count
  FROM public.post_images
  WHERE post_id = NEW.post_id
    AND (TG_OP = 'INSERT' OR id <> NEW.id);

  IF existing_count >= 5 THEN
    RAISE EXCEPTION 'Each post may have at most 5 images'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_max_post_images() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_enforce_max_post_images ON public.post_images;
CREATE TRIGGER trg_enforce_max_post_images
  BEFORE INSERT OR UPDATE OF post_id ON public.post_images
  FOR EACH ROW EXECUTE FUNCTION public.enforce_max_post_images();

-- Sync new Supabase Auth user to public.profiles (strictly NO email stored in profiles)
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  raw_name text;
  safe_display_name text;
  raw_avatar text;
  safe_avatar_url text;
BEGIN
  raw_name := COALESCE(
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'display_name'), ''),
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'name'), ''),
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'preferred_username'), ''),
    'สมาชิก TrickWise'
  );
  safe_display_name := btrim(left(raw_name, 80));

  raw_avatar := COALESCE(
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'avatar_url'), ''),
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'picture'), '')
  );
  IF raw_avatar IS NOT NULL AND raw_avatar ~* '^https://' THEN
    safe_avatar_url := left(raw_avatar, 500);
  ELSE
    safe_avatar_url := NULL;
  END IF;

  INSERT INTO public.profiles (id, display_name, avatar_url)
  VALUES (NEW.id, safe_display_name, safe_avatar_url)
  ON CONFLICT (id) DO UPDATE
    SET avatar_url = COALESCE(public.profiles.avatar_url, EXCLUDED.avatar_url);

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- ============================================================================
-- 5. Row-Level Security (ENABLED on all 16 tables; Server API Proxy only)
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.niche_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_niche_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_references ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expert_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expert_domains ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expert_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.profiles,
  public.categories,
  public.topics,
  public.niche_tags,
  public.posts,
  public.post_images,
  public.post_niche_tags,
  public.post_references,
  public.reviews,
  public.comments,
  public.expert_applications,
  public.expert_domains,
  public.expert_notes,
  public.reports,
  public.site_settings,
  public.admin_audit_logs
FROM anon, authenticated;

GRANT ALL ON TABLE
  public.profiles,
  public.categories,
  public.topics,
  public.niche_tags,
  public.posts,
  public.post_images,
  public.post_niche_tags,
  public.post_references,
  public.reviews,
  public.comments,
  public.expert_applications,
  public.expert_domains,
  public.expert_notes,
  public.reports,
  public.site_settings,
  public.admin_audit_logs
TO service_role;

-- ============================================================================
-- 6. Storage Buckets (post-images public read; expert-evidence STRICTLY private)
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'post-images',
  'post-images',
  true,
  5242880,
  ARRAY['image/png', 'image/jpeg', 'image/webp']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'expert-evidence',
  'expert-evidence',
  false,
  10485760,
  ARRAY['image/png', 'image/jpeg', 'image/webp', 'application/pdf']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Ensure no accidental public read policy exposes expert-evidence
DROP POLICY IF EXISTS "Public read expert-evidence" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated read expert-evidence" ON storage.objects;
