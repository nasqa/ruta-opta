# Blog launch day

From the merged code to a public blog at www.rutaopta.org/es/blog. In order; each step has a check and a way back. It costs about 30 Netlify credits: one deploy of the blog and one build of the landing. The consoles are in `blog-infra.md`.

**The rule that orders everything:** nobody outside the team may create an account before the policy that covers accounts is live. The landing goes first (the owner's choice, 2026-12-23): its build carries the policy and the rewrites **together**, so the policy is live before the new blog is. Until the blog's deploy is out, www/es/blog shows the old blog build, built with `AUTH_OPEN_SIGNUP=off`; that short window is accepted. Never publish #30 without the policy. `AUTH_OPEN_SIGNUP=on` goes in only when no open register action holds it back. Until then invite nobody outside the team either: an invitation creates an account whatever `AUTH_OPEN_SIGNUP` says.

## Before the day

- [x] The owner approved the exact policy text on 2026-12-22 (`docs/privacy/drafts/blog-policy-assembled-2026-12-22.md`).
- [ ] Its pull request (`feat/blog-privacy-policy`) has the day's date in `Privacy.effective`, in both languages, with the new hash in the register.
- [ ] Zoho Campaigns was checked for who is on the news list, and with those two its publish blockers are closed in the register.
- [ ] The three pull requests are green: the blog's (`feat/blog-seo`), #29 and #30.
- [ ] **Automatic builds are stopped on both Netlify sites** (Build and deploy, Build settings). A merge would otherwise build with whatever variables exist at that moment. While builds are stopped there are no new previews: keep #30's.
- [ ] `www.rutaopta.org` is already in Turnstile's hostnames and in the Google client (origin, and `https://www.rutaopta.org/api/auth/callback/google`). Google can take hours to apply a change.
- [ ] Neon's console says the project is in `aws-us-east-2` (Ohio): the policy says so.
- [ ] Netlify has `MEDIA_CLEANUP_TOKEN` with the scope Functions, and the log of `media-cleanup` says `200`. Without it the 30-day trash the policy promises never empties.

**Backups are off.** The nightly backup and the migration workflow do nothing until their secrets exist in GitHub: on 2026-12-22 both ran, ended green and did nothing. See "Turn on the backup" below. Until then the restore point of step 1 is the only copy.

## The day

| # | Do | Check | Way back |
|---|---|---|---|
| 1 | **Restore point** in Neon (a branch or a snapshot). There is one from 2026-12-22: take a new one if anything was written since | Neon lists it with today's time | None needed |
| 2 | **Sign-in limit, on #30's preview.** From the laptop, send four requests (command A). Then one from a phone on mobile data | Command B in Neon shows two different addresses | Nothing changed. If both share one key, all readers share the library's 3 tries every 10 seconds: launch only if that is acceptable. If there is no row, sign-in has no limit but the captcha. Either way open an issue |
| 3 | **Migration 0005**, from the laptop (command C) | It prints `migrations applied`; command D returns 2 rows. The blog that is running still opens | Leave it: it only adds, and the old code works with it. If it stops halfway nothing is applied, because it is one transaction |
| 4 | **Variables** of the blog's site: `SITE_URL=https://www.rutaopta.org`, `BLOG_INDEXING=on`, and `AUTH_OPEN_SIGNUP=on` only if no open register action holds it back | Read them back. Nothing changes until a deploy | Put the old values back |
| 5 | **Merge #29, the blog's pull request, the policy and #30**, in that order, with builds stopped on both sites. `main` wants each one up to date with `check` green: update the next after each merge | `main` has them and Netlify built nothing | Revert the merges |
| 6 | **One landing build:** start its builds again (nothing builds by itself), Trigger deploy | Its log ends well; `/es/privacidad` shows the day's date; `/es/blog` answers through the rewrite, still from the old blog build | Deploys, the previous one, Publish deploy (free): the policy and the rewrites leave together |
| 7 | **One blog deploy:** activate builds, Trigger deploy, stop builds again | On `rutaopta-blog.netlify.app`: `/es/blog` opens, its canonical says www, and it has no `x-robots-tag` (command E). Sign-in does not work on this host any more: that is expected | Deploys, the previous one, Publish deploy (free). Then step 4's way back |
| 8 | **On www:** command F. Then by hand: `/es/privacidad` and `/en/privacy` show today's date and the accounts section; "Entrar" with a Google account that is not on the team lands on the blog; support a post; delete that account; try to use it again and it is a new one | All of it | Blog: its previous deploy (free); www then shows the old blog build, accounts closed. Landing: Deploys, the previous one, Publish deploy (free). The blog, its sign-in and the new policy leave www together, so the rule holds |
| 9 | **One real photo:** a new post, a phone photo as the cover, publish. Only a photo whose people authorized it | The post shows it from `img.rutaopta.org`, the shared link shows its card, and the downloaded photo has no location | Move the post to the trash. If the upload fails, the function's log names the step |
| 10 | **Clean up** (below) | | |

If the policy cannot go out that day, stop before step 4. If the blog's deploy fails, www/es/blog keeps the old blog build, with accounts closed: fix and deploy again, or take the landing back to hide it.

## Commands

```sh
# A. Four tries. 403 CAPTCHA_FAILED is the right answer: the try is counted before the captcha
p=https://deploy-preview-30--rutaopta.netlify.app
for i in 1 2 3 4; do curl -s -o /dev/null -w '%{http_code}\n' -X POST "$p/api/auth/sign-in/social" -H 'content-type: application/json' -d '{"provider":"google"}'; done

# C. From an up-to-date checkout of main. Paste Neon's direct address (no "-pooler"); it is not shown
read -rs DATABASE_URL_UNPOOLED; export DATABASE_URL_UNPOOLED
npm ci && npm run db:migrate -w apps/blog; unset DATABASE_URL_UNPOOLED

# E. On the blog's own host: no line for the page, noindex for the API
b=https://rutaopta-blog.netlify.app
curl -sI "$b/es/blog" | grep -i x-robots-tag; curl -sI "$b/api/auth/ok" | grep -i x-robots-tag
curl -s "$b/es/blog" | grep -o 'rel="canonical" href="[^"]*"'

# F. On www
w=https://www.rutaopta.org
curl -sI "$w/es/blog" | grep -iE '^HTTP|x-robots-tag|set-cookie'       # 200, and neither of the other two
curl -sI "$w/api/auth/get-session" | grep -iE '^HTTP|cache-control'    # 200, no-store or private
curl -sI "$w/blog" | grep -iE '^HTTP|^location'                        # 301 to /es/blog
curl -s "$w/robots.txt"                                                # both sitemaps
curl -s "$w/es/blog/sitemap.xml" | grep -c '<loc>'                     # 1 or more
```

In Neon's SQL editor, read only:

```sql
-- B. Two addresses at the start of the keys
select key, count from auth_rate_limits order by last_request desc limit 10;
-- D. Two rows
select table_name, column_name from information_schema.columns where (table_name, column_name) in (('post_revisions', 'note'), ('posts', 'cover_alt'));
```

## Clean up, the same day

- [ ] CORS to www only, and the two lifecycle files, which now carry the 7-day rule for unfinished uploads. The commands are in `blog-infra.md`, "Cloudflare R2"; `lifecycle list` shows two rules on each bucket.
- [ ] Remove `rutaopta-blog.netlify.app` from Turnstile's hostnames, and its origin and return address from the Google client. Then sign in once more on www.
- [ ] Builds: leave the blog's stopped or activate them, but decide it. Active, every merge that touches `apps/blog` or the lockfile costs a deploy.
- [ ] Record the publication of the policy in the register (workbook, case 11, step 17).
- [ ] **Delete the Neon restore points within 35 days.** They are copies of personal data, and the policy says copies go in 35 days at most.

## Turn on the backup

Do it before the first real readers. It needs six secrets in GitHub (Settings, Secrets and variables, Actions), all at once: with only some of them the nightly run fails.

1. `BLOG_DATABASE_URL_UNPOOLED`: Neon's direct address, of the role that owns the tables. This one also turns on the migration workflow, and from then on a merge that touches `apps/blog/drizzle` migrates by itself.
2. `BLOG_BACKUP_AGE_RECIPIENT`: the public half of a key made with `age-keygen` on the laptop. The private half never leaves the owner.
3. `BLOG_BACKUP_R2_ACCOUNT_ID`, `BLOG_BACKUP_R2_BUCKET`, `BLOG_BACKUP_R2_ACCESS_KEY_ID`, `BLOG_BACKUP_R2_SECRET_ACCESS_KEY`: the private backups bucket and a token for it alone.

Then run `blog-backup` by hand and do the restore drill (`blog-restore-drill.md`). A backup nobody has restored is not a backup.
