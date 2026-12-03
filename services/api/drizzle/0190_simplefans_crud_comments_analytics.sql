-- SimpleFans Round 2: nested comments, comment likes, and analytics support

ALTER TABLE fans_post_comments
    ADD COLUMN IF NOT EXISTS parent_comment_id uuid REFERENCES fans_post_comments(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS likes_count integer NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS fans_post_comments_parent_idx
    ON fans_post_comments (parent_comment_id);

CREATE TABLE IF NOT EXISTS fans_comment_likes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    comment_id uuid NOT NULL REFERENCES fans_post_comments(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS fans_comment_likes_unique_idx
    ON fans_comment_likes (comment_id, user_id);
