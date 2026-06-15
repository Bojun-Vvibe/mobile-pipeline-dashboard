#!/bin/bash
set -e

echo "--- 1. Cleaning up ---"
rm -rf deploy deploy.zip
rm -rf client/dist
rm -rf server/dist

echo "--- 2. Building Client ---"
cd client
npm install
npm run build
cd ..

echo "--- 3. Building Server ---"
cd server
npm install
npm run build
cd ..

echo "--- 4. Preparing Deployment Package ---"
mkdir deploy
cp -r server/dist deploy/dist
cp server/package.json deploy/
# EXCLUDE local data folder to prevent overwriting production data
# cp -r server/data deploy/data
# Ensure public folder exists
mkdir -p deploy/public
# Copy client build to server's public folder for serving
cp -r client/dist/* deploy/public/
# Copy package-size dashboard frontend
cp -r server/public/package-size deploy/public/package-size

echo "--- 4.5 Installing Production Dependencies ---"
cd deploy
npm install --omit=dev
cd ..

echo "--- 5. Zipping ---"
cd deploy
zip -r ../deploy.zip .
cd ..

echo "--- SUCCESS ---"
echo "deploy.zip is ready."
ls -lh deploy.zip
