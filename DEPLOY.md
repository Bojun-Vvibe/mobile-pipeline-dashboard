# Deployment Guide (No AZ CLI / No User Account Required)

Since you cannot use `az login` or interactive authentication on the environment, we will use **Zip Deploy** with **Publish Profile** credentials. This is the standard "offline-like" deployment method for Azure App Service.

## Prerequisites

1.  **Azure App Service (Web App)** created in Azure Portal.
    *   Runtime: **Node.js 20 LTS** (or similar).
    *   OS: **Linux** (Recommended) or Windows.
2.  **Deployment Credentials**:
    *   Go to **Azure Portal** -> Your App Service -> **Deployment Center** -> **FTPS credentials**.
    *   Note the `Username` and `Password`.
    *   OR: Download the **Publish Profile** (`.publishsettings` file) from the Overview blade, but FTPS credentials are easier for the script below.

## Step 1: Build the Project

Run the provided PowerShell script to build the client and server, and package them into a single `deploy.zip` file.

```powershell
./build_deploy_artifact.ps1
```

This will create a `deploy.zip` file in your project root.

## Step 2: Deploy to Azure

You can deploy the zip file using a simple PowerShell command from your local machine (where you have internet access), or from any machine that can reach Azure. You do **not** need `az` CLI installed.

Replace the variables below with your App Service details:

```powershell
$appName = "your-app-service-name"
$username = "your-deployment-username" # From Deployment Center (usually starts with $)
$password = "your-deployment-password"
$zipFilePath = ".\deploy.zip"

# Endpoint for Zip Deploy
$apiUrl = "https://$appName.scm.azurewebsites.net/api/zipdeploy"

# Authorization Header (Basic Auth)
$base64AuthInfo = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes(("${username}:${password}")))

# Upload
Write-Host "Deploying $zipFilePath to $appName..."
Invoke-RestMethod -Uri $apiUrl -Headers @{Authorization=("Basic $base64AuthInfo")} -Method POST -InFile $zipFilePath -ContentType "multipart/form-data"

Write-Host "Deployment trigger sent. Check Azure Portal for status."
```

## Troubleshooting

-   **Runtime Error ("Application Error" or 503)**:
    -   Check `Log Stream` in Azure Portal.
    -   Ensure `package.json` is at the root of the deployed zip (our script ensures this).
    -   Ensure `WEBSITE_RUN_FROM_PACKAGE` is set to `1` in App Service Configuration (optional but recommended for Zip Deploy).
    -   App Service will automatically run `npm install` and `npm start` based on `package.json`.

## Configuration

In Azure Portal -> **Configuration (Environment Variables)**, add:
-   `AZ_ORG_URL`: Your ADO Org URL
-   `AZ_PROJECT`: Your ADO Project
-   `PERSISTENT_DATA_PATH`: Checks if the path exists; if not, creates it. Used to store `dashboard_config.json` persistently (e.g., `/home/data`).

**GitHub Authentication** (choose one):

Option 1 — **GitHub App** (Recommended):
-   `GITHUB_APP_ID`: Your GitHub App ID (e.g., `123456`)
-   `GITHUB_APP_INSTALLATION_ID`: The installation ID (find it in the App's installation URL)
-   `GITHUB_APP_PRIVATE_KEY`: Base64-encoded private key (`cat your-app.pem | base64`)
-   `GITHUB_APP_CLIENT_ID`: (Optional) Client ID for reference

Option 2 — **Personal Access Token** (Legacy):
-   `GITHUB_TOKEN`: A GitHub PAT with `actions:read` scope

Optional:
-   `GITHUB_COOKIE`: (If needed for merge queue page scraping fallback)

**Note on Runtime Authentication**:
If your server needs to run `az` commands (for `az pipelines`), it will fail because `az` is not logged in on the App Service.
**Recommendation**: Switch to using a **Service Principal**.
1.  Create a Service Principal in Azure AD.
2.  Add `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_CLIENT_SECRET` in environment variables.
3.  Modify your start script or code to run `az login --service-principal ...` before starting the app, OR use the Node.js Azure SDK instead of CLI calls.
