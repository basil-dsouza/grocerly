# Grocerly — Human Actions & External Setup Guide

Everything inside the repository runs **locally with zero cloud accounts**. Use this checklist when you are ready to push to GitHub, deploy to Google Cloud Platform's always-free tier, and enable Google OAuth2 sign-in.

---

## 1. Local Development Prerequisites (Optional Tweaks)

* [x] **Install the Firestore Emulator** (if not already installed):
  ```powershell
  gcloud components install cloud-firestore-emulator --quiet
  ```
* [ ] **Target Java 25 (optional permanent env var):**
  JDK 25 is already installed at `C:\Applications\Development\SDK\Java\jdk-25.0.4.1`, while your system `JAVA_HOME` currently points to JDK 21. You can either leave it as-is and override per terminal session, or permanently point `JAVA_HOME` to `C:\Applications\Development\SDK\Java\jdk-25.0.4.1`.
* [ ] **No GCP project or OAuth keys are needed locally.** Use `@Profile("local")` with the built-in `/dev` persona switcher and data seeder.

---

## 2. GitHub Repository Setup

* [x] Create a new repository on GitHub (`basil-dsouza/grocerly`).
* [x] Initialize git (if not yet done), commit, and push:
  ```powershell
  git init -b main
  git add .
  git commit -m "Initial Grocerly implementation (Phases 0-2)"
  git remote add origin git@github.com:basil-dsouza/grocerly.git
  git push -u origin main
  ```
* [x] After completing Sections 3–6 below, add these **Repository Secrets** under **Settings → Secrets and variables → Actions**:

  | Secret Name | Where to Get It |
  | --- | --- |
  | `GCP_PROJECT_ID` | Section 3 (e.g., `grocerly-prod-12345`) |
  | `GCP_WORKLOAD_IDENTITY_PROVIDER` | Section 6 (`projects/<NUM>/locations/global/workloadIdentityPools/.../providers/...`) |
  | `GCP_SERVICE_ACCOUNT` | Section 6 (`github-deployer@<PROJECT_ID>.iam.gserviceaccount.com`) |
  | `GOOGLE_OAUTH_CLIENT_ID` | Section 5 |
  | `GOOGLE_OAUTH_CLIENT_SECRET` | Section 5 |
  | `JWT_SIGNING_SECRET` | Generate a random 32+ byte Base64 string (e.g., `[Convert]::ToBase64String((1..48 | %{ Get-Random -Maximum 256 }))`) |

* [ ] Add **Repository Variable** (optional if you use a custom domain):
  * `APP_BASE_URL` — e.g., `https://<PROJECT_ID>.appspot.com`

---

## 3. Google Cloud Project & Always-Free Tier Setup

* [x] **Create a GCP project:**
  ```bash
  gcloud projects create <PROJECT_ID> --name="Grocerly"
  gcloud config set project <PROJECT_ID>
  ```
* [x] **Link a Billing Account** (required even for the always-free tier) and immediately set a **Budget Alert** at **\$1** and **\$5**/month in **Billing → Budgets & alerts** so there are never surprises.
* [x] **Enable required APIs:**
  ```bash
  gcloud services enable \
    appengine.googleapis.com \
    firestore.googleapis.com \
    cloudbuild.googleapis.com \
    artifactregistry.googleapis.com \
    iamcredentials.googleapis.com
  ```
* [x] **Initialize App Engine** in a permanent always-free region (cannot be changed later — e.g., `us-central` or `australia-southeast1` / closest free region):
  ```bash
  gcloud app create --region=<REGION>
  ```
* [x] **Create Cloud Firestore `(default)` database in Native Mode** in the **same region** as App Engine:
  ```bash
  gcloud firestore databases create \
    --database="(default)" \
    --location=<FIRESTORE_LOCATION> \
    --type=firestore-native
  ```
  *(Note: Always-free quota applies to the `(default)` database only: 1 GiB storage, 50k reads/day, 20k writes/day.)*

---

## 4. Artifact Registry Cleanup Policy (Cost Hygiene)

App Engine builds container images into Artifact Registry (`gae-standard` / `app-engine-tmp` repository). Without a cleanup policy, stale deployment images accumulate past the free storage limit.

* [x] Create `src/main/appengine/cleanup-policy.json` (version-controlled alongside `app.yaml`):
  ```json
  [
    {
      "name": "keep-latest-3",
      "action": { "type": "Keep" },
      "mostRecentVersions": {
        "keepCount": 3
      }
    },
    {
      "name": "delete-old-versions",
      "action": { "type": "Delete" },
      "condition": {
        "tagState": "ANY",
        "olderThan": "86400s"
      }
    }
  ]
  ```
* [x] Apply the policy after your first App Engine deployment (once the repository exists — check name with `gcloud artifacts repositories list`):
  ```bash
  gcloud artifacts repositories set-cleanup-policies gae-standard \
    --location=us-central1 \
    --policy=src/main/appengine/cleanup-policy.json
  ```

---

## 5. Google OAuth2 Credentials

* [x] Open **APIs & Services → OAuth consent screen** in GCP Console.
  * User Type: **External** (or Internal if using Google Workspace).
  * App name: **Grocerly**.
  * Publishing status: **Testing** — add the 3–4 household Gmail addresses under **Test users** (keeps setup simple without Google app verification).
* [x] Open **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
  * Application type: **Web application**
  * Authorized JavaScript origins:
    * `https://<PROJECT_ID>.appspot.com`
    * `http://localhost:8080` *(optional, if testing real OAuth locally)*
  * Authorized redirect URIs:
    * `https://<PROJECT_ID>.appspot.com/login/oauth2/code/google`
    * `http://localhost:8080/login/oauth2/code/google` *(optional)*
* [x] Copy **Client ID** and **Client Secret** into GitHub Secrets (`GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`).

---

## 6. Keyless GitHub Actions CI/CD (Workload Identity Federation)

* [x] Create a deployer service account:
  ```bash
  gcloud iam service-accounts create github-deployer \
    --display-name="GitHub Actions App Engine Deployer"
  ```
* [x] Grant minimal deployment roles:
  ```bash
  for ROLE in \
    roles/appengine.deployer \
    roles/appengine.serviceAdmin \
    roles/cloudbuild.builds.editor \
    roles/storage.admin \
    roles/artifactregistry.writer \
    roles/iam.serviceAccountUser; do
    gcloud projects add-iam-policy-binding <PROJECT_ID> \
      --member="serviceAccount:github-deployer@<PROJECT_ID>.iam.gserviceaccount.com" \
      --role="$ROLE"
  done
  ```
* [x] Create a Workload Identity Pool and GitHub OIDC Provider:
  ```bash
  PROJECT_NUMBER=$(gcloud projects describe <PROJECT_ID> --format="value(projectNumber)")

  gcloud iam workload-identity-pools create "github-pool" \
    --location="global" \
    --display-name="GitHub Actions Pool"

  gcloud iam workload-identity-pools providers create-oidc "github-provider" \
    --location="global" \
    --workload-identity-pool="github-pool" \
    --display-name="GitHub Provider" \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
    --attribute-condition="assertion.repository == 'basil-dsouza/grocerly'"

  gcloud iam service-accounts add-iam-policy-binding \
    "github-deployer@<PROJECT_ID>.iam.gserviceaccount.com" \
    --role="roles/iam.workloadIdentityUser" \
    --member="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/github-pool/attribute.repository/basil-dsouza/grocerly"
  ```
* [x] Store these in GitHub Secrets:
  * `GCP_WORKLOAD_IDENTITY_PROVIDER`: `projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/github-pool/providers/github-provider`
  * `GCP_SERVICE_ACCOUNT`: `github-deployer@<PROJECT_ID>.iam.gserviceaccount.com`

---

## 7. App Engine Runtime Environment Variables & Post-Deploy Smoke Test

The GitHub Actions workflow generates/injects `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, and `JWT_SIGNING_SECRET` into the App Engine deployment (never committed to git).

* [ ] After the first deploy completes:
  1. Visit `https://<PROJECT_ID>.appspot.com/actuator/health` → confirm `{"status":"UP"}`.
  2. Visit `https://<PROJECT_ID>.appspot.com` → confirm the Google Sign-In screen loads and **no `/dev` toolbar** is visible.
  3. Confirm `/api/dev/personas` returns `401` or `404` (never `200`) in production.
  4. Sign in with your Google account, create a household, refresh, and confirm your session persists via the `GROCERLY_SESSION` HTTP-only cookie.
  5. Confirm in **App Engine → Instances** that instance class is `F2` with `min_instances: 0` and `max_instances: 1`.

---

## 8. Later / Production Polish

* [ ] Complete Google Auth Platform branding (app logo, homepage/privacy links if desired) and switch OAuth Publishing status from **Testing** to **In production (Published)**.
* [ ] Map custom domain under **App Engine → Settings → Custom domains** (and add the base domain to Google Auth Platform **Authorized domains**).
