const express = require('express');
const { DefaultAzureCredential, ManagedIdentityCredential } = require('@azure/identity');
const axios = require('axios');

const app = express();
const port = process.env.PORT || 8000;

app.get('/ping', (req, res) => {
  res.send('pong');
});

app.get('/', async (req, res) => {
  try {
    const adoOrgUrl = process.env.ADO_ORG_URL;
    const adoProject = process.env.ADO_PROJECT;
    const clientId = process.env.MANAGED_IDENTITY_CLIENT_ID;

    let html = `
    <head>
        <title>ADO Node.js Verify</title>
        <style>
            body { font-family: sans-serif; padding: 20px; }
            .box { border: 1px solid #ccc; padding: 15px; margin-bottom: 10px; border-radius: 5px; }
            .success { background-color: #e6fffa; border-color: #b2f5ea; }
            .error { background-color: #fff5f5; border-color: #feb2b2; }
        </style>
    </head>
    `;

    if (!adoOrgUrl || !adoProject) {
        return res.status(500).send(html + `<div class='box error'><h1>⚠️ Config Missing</h1><p>Please set ADO_ORG_URL and ADO_PROJECT</p></div>`);
    }

    console.log(`Target: ${adoOrgUrl}/${adoProject} using ClientID: ${clientId || 'System Assigned'}`);

    // 1. Get Credential
    let credential;
    try {
        if (clientId) {
            credential = new ManagedIdentityCredential(clientId);
        } else {
            credential = new DefaultAzureCredential();
        }
    } catch (err) {
        return res.status(500).send(html + `<div class='box error'><h1>Credential Init Failed</h1><p>${err.message}</p></div>`);
    }

    // 2. Get Token
    console.log("Acquiring token...");
    let token;
    try {
        const tokenResponse = await credential.getToken("499b84ac-1321-427f-aa17-267ca6975798/.default");
        token = tokenResponse.token;
        console.log("Token acquired.");
    } catch (err) {
        console.error("Token error:", err);
        return res.status(500).send(html + `<div class='box error'><h1>❌ Token Failed</h1><p>VNET/Network Issue?</p><p>${err.message}</p></div>`);
    }

    // 3. Call API - Fetch specific pipeline data
    const definitionId = "50436";
    const apiUrl = `${adoOrgUrl}/${adoProject}/_apis/build/builds?definitions=${definitionId}&top=5&api-version=7.1`;
    console.log(`Calling API: ${apiUrl}`);

    try {
        const response = await axios.get(apiUrl, {
            headers: { Authorization: `Bearer ${token}` },
            timeout: 10000 // 10s timeout
        });

        return res.status(200).send(html + `
        <div class='box success'>
            <h1>✅ Pipeline ${definitionId} Data Retrieved</h1>
            <p>Code: ${response.status}</p>
            <p>Showing last 5 builds for definition <b>${definitionId}</b>:</p>
            <pre>${JSON.stringify(response.data, null, 2).substring(0, 2000)}...</pre>
        </div>`);
    } catch (err) {
        console.error("API error:", err.message);
        let errorMsg = err.message;
        if (err.response) {
            errorMsg += `<br>Status: ${err.response.status}<br>Data: ${JSON.stringify(err.response.data)}`;
        }
        return res.status(500).send(html + `<div class='box error'><h1>⚠️ API Call Failed</h1><p>${errorMsg}</p></div>`);
    }

  } catch (error) {
      console.error("Fatal:", error);
      res.status(500).send(`Fatal Error: ${error.message}`);
  }
});

app.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
});
