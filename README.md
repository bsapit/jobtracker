# Job Tracker

Checklist of job applications. Check each one off as you apply, and attach the resume and cover letter used for it.
On first load it imports the 23 jobs from the Job Application Tracker CSV (once only; edit or delete freely).
Data lives in Netlify Blobs (job list + uploaded documents, 5 MB max each).

## Deploy
1. Push this folder to a new GitHub repo (e.g. `job-tracker`).
2. Netlify > Add new site > Import from Git > pick the repo. No build command needed; publish dir is `public` (already in netlify.toml).
3. Site settings > Environment variables > add `JOBTRACKER_PASSCODE` with a passcode of your choice (12+ characters; a short one can trip Netlify secret scanning). Redeploy.
   (Without it, anyone with the URL could read your resumes.)
4. Open the site, enter the passcode once (remembered in that browser).

## Attaching documents from Claude
`SITE=https://yoursite.netlify.app PASS=passcode node upload.mjs "Company" "role or location or -" resume|cover file.docx`

## Local preview
`npm install && JOBTRACKER_PASSCODE=test node dev.mjs` then open http://localhost:8888 (in-memory, resets on restart).

## Change the colors
Edit the variables at the top of `public/index.html` (`:root { ... }`).
