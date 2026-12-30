# Deployment

The build output is a folder of static files (`dist/`, about 18 MB, most of it the face-tracking runtime and model). There is no backend, database, environment variable or secret. The runtime and model load only when someone starts a measurement.

## Render

[render.yaml](../render.yaml) describes the site.

1. Merge this branch into `main` and push it to GitHub.
2. In the [Render dashboard](https://dashboard.render.com), choose **New > Blueprint** and select the repository.
3. Review the plan. It should list one static site called `pulsedetect`. Apply it.
4. Open the `https://…onrender.com` address and work through the checklist below.

Later pushes to `main` deploy automatically.

## Other hosts

Any static host with HTTPS works. Build command `npm ci && npm run build`, output folder `dist`, Node 22.12 or newer. Paths are relative, so a sub-path such as GitHub Pages works too. The privacy policy is part of `index.html` and needs no host support. Copy the headers from `render.yaml` if the host allows it.

## Checklist after deploying

- The address starts with `https://`. Browsers refuse camera access otherwise.
- The Lab shows a reading within a second or two.
- "Start camera" asks for permission and then outlines your face.
- In the browser's network panel, every request goes to your own address, also after a minute of measuring.
- It works on a phone.

## If something fails

| Symptom | Cause |
|---|---|
| "This page is not on HTTPS" | Opened over `http://` on an address other than localhost |
| "The face tracker could not start" | `/wasm/` or `/models/` missing from the deployment, or the host replaced the security policy |
| Camera never asks | The page is inside another site's frame, or permission was denied before |
| Build fails on `node:` or syntax errors | Node is older than 22.12 |
