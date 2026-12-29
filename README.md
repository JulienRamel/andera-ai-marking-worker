<p align="center">
  <img src="https://andera.top/img/github.png" alt="Andera" style="max-width: 100%; height: auto;"/>
</p>

# Andera AI Marking Worker

This repository is an [Andera](https://andera.top) Worker built to mark AI-generated images, and to tell later whether an image was marked. It was made for the machine-readable marking required by the EU AI Act ([Article 50](https://artificialintelligenceact.eu/article/50/)), with the two layers described for images in the European [Code of Practice](https://digital-strategy.ec.europa.eu/en/policies/code-practice-ai-generated-content). It runs on the CPU, needs no paid service, and takes about 0.4s per 1024px image.

**Andera** is a high-performance, open-source Task Orchestration Platform (TOP) designed for simplicity, flexibility, and scalability. It enables you to build, run, and manage distributed workers for any kind of task, from AI agents to automation scripts.

---

## What does it add to an image?

`markImage` adds, in this order:

1. **An invisible watermark** in the pixels, with [TrustMark](https://github.com/adobe/trustmark) (variant P). It survives JPEG and WebP compression, resizing down to about 300px, light cropping and screenshots.
2. **A "made with AI" label**: IPTC `DigitalSourceType` in XMP metadata, readable by standard image tools.
3. **A [C2PA](https://c2pa.org) signature** (Content Credentials) with the same label and a trusted timestamp. Any later change to the file is detected.

`verifyImage` reads them back. The watermark still tells where an image comes from when its metadata is gone.

> Call `markImage` last, after any resizing, logo or conversion: a later change breaks the signature.

---

## What is Andera?

Andera is composed of three main components:
- **Load Balancer:** Routes and prioritizes tasks, manages worker clusters, and provides a dashboard for monitoring.
- **Base Worker:** A template project for building your own custom workers by adding business logic (functions, services, helpers, tags).
- **Worker Core:** The core engine, included as a dependency, that handles all non-business logic for workers.

Learn more: [Andera Documentation](https://andera.top/docs/)

---

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (Node 24 LTS recommended, 24.22.1+)
- [npm](https://www.npmjs.com/) or [yarn](https://yarnpkg.com/)
- `curl` and `openssl`, for the two setup scripts
- [Docker](https://www.docker.com/) (optional, for containerized deployment)

### Installation

```sh
git clone git@github.com:JulienRamel/andera-ai-marking-worker.git
cd andera-ai-marking-worker
cp .env.example .env
npm install
./scripts/fetch-models.sh                 # TrustMark models, 65MB, published by Adobe
./scripts/create-certificate.sh "My App"  # signing certificate, in certs/
```

Edit `.env` to set your keys and configuration.

---

## Configuration

- All environment variables are documented in `.env.example`.
- For advanced configuration, see the [Base Worker Configuration Guide](https://andera.top/docs/base-worker/configuration/).

| Variable                | Description                                                                                         | Default          |
|-------------------------|-----------------------------------------------------------------------------------------------------|------------------|
| GENERATOR_NAME          | Name of the application that made the images, written in the label and the signature.               | (required)       |
| WATERMARK_ID            | Identifier hidden in the pixels: exactly 5 ASCII characters. Older images need the same value.      | (required)       |
| TIMESTAMP_URL           | Time authority (RFC 3161) for the signature. Empty: signed without a trusted time, and faster.      | (none)           |
| SIGN_CERTIFICATE_PATH   | Certificate chain, in PEM: the signing certificate first, the authority last.                       | `certs/sign.pem` |
| SIGN_PRIVATE_KEY_PATH   | EC P-256 private key of the certificate, in PEM.                                                    | `certs/sign.key` |
| WATERMARK_STRENGTH      | Above 0, up to 1. Lower is less visible on plain backgrounds, and less resistant.                   | `0.95`           |
| MAX_PIXELS              | Largest image accepted, in pixels.                                                                  | `32000000`       |
| MODELS_PATH             | Folder of the TrustMark models.                                                                     | `models`         |
| CPUS, MEM_LIMIT         | Docker only: limits of the container.                                                               | `4`, `3g`        |

With Docker, the paths are fixed: the models are in the image, and the certificate is mounted from `certs/`.

### Signing certificate

The certificate created by the script is free and your own. C2PA tools read the signature but report it as untrusted. To be recognized, go through the [C2PA conformance program](https://c2pa.org/conformance/), then replace `certs/sign.pem` and `certs/sign.key`.

Back up `certs/`: with another certificate, the signatures of older images are no longer recognized as yours. The watermark still is. The signing certificate lasts 10 years, and its authority 20. To renew it, run the script again with `certs/ca.key`, `certs/ca.pem` and the same name; keep `ca.key` away from the server the rest of the time.

An image signed with a trusted time stays `valid` after the certificate expires.

---

## Usage

### Manual setup

#### Run the application

```sh
npm run dev
```

#### Build & Run in Production

```sh
npm run build
npm start
```

### Docker setup

The image downloads the models by itself. Only the certificate is needed, readable by the user of the container:

```sh
./scripts/create-certificate.sh "My App"
sudo chown 1000:1000 certs/sign.pem certs/sign.key
```

#### Create a Docker network for Andera

```sh
docker network create andera-net
```

#### Build the Docker image

```sh
docker-compose build
```

#### Run the stack

```sh
docker-compose up
```

This will start the AI Marking Worker with all environment variables from your `.env` file.

> **Do not use `docker run` directly.** The recommended way is to use `docker-compose up` to ensure all dependencies and configuration are handled correctly.

The image is named `julienramel/andera-ai-marking-worker` by default.

---

## Endpoints

- `POST /task`: Receives tasks for execution
- `GET /health`: Public status info; more details with authentication
- `GET /logs`: Recent log lines, bounded by `MAX_LOGS` (authentication required)
- `POST /on` and `/off`: Enable/disable task acceptance

All endpoints return gzipped data. Logs are managed natively.
See [API Reference](https://andera.top/docs/base-worker/usage/) for details.

---

## Mark an image

Send a POST request to the `/task` endpoint with the image in base64:

```bash
base64 < photo.png | tr -d '\n' \
  | jq -Rs '{ function: "markImage", contract: 1, mode: "sync", input: { image: . } }' \
  | curl -s -X POST http://localhost:3000/task \
    -H "Authorization: Bearer $AUTH_KEY" \
    -H "Content-Type: application/json" \
    -d @- \
  | jq -r .result.image | base64 -d > marked.png
```

### Input (both functions)

| Option | Type   | Default    | Description                                                                                       |
|--------|--------|------------|---------------------------------------------------------------------------------------------------|
| image  | string | (required) | PNG, JPEG or WebP file, in base64. `REQUEST_BODY_LIMIT` (10mb) applies to the whole request.       |

### Result of `markImage`

| Field       | Description                                        |
|-------------|----------------------------------------------------|
| image       | The marked image, always a PNG, in base64.         |
| mimeType    | `image/png`                                        |
| watermarkMs | Time spent on the watermark and the label.         |
| signatureMs | Time spent on the signature, timestamp included.   |

---

## Verify an image

Same request, with `"function": "verifyImage"`:

```json
{
  "marked": true,
  "watermark": true,
  "signature": { "status": "valid", "signedBy": "My App", "signedAt": "2026-12-24T09:07:04+00:00" }
}
```

| `signature.status` | Meaning                                                        |
|--------------------|----------------------------------------------------------------|
| `valid`            | Signed with your certificate, and unchanged since.             |
| `modified`         | The file was changed after it was signed.                      |
| `other`            | Unchanged, but signed by someone else, or with an expired certificate and no trusted time. |
| `none`             | No signature, for example after a screenshot.                  |

When both functions share a Worker, send `verifyImage` with a lower priority (a larger `priority` number), so that verifications never delay the marking.

`marked` is `true` when the watermark is found or when the signature is `valid`. Nothing is fetched from the network to verify a file, and images are never written to disk.

---

## Limits

- The watermark is lost on thumbnails of about 100px and on crops of a third of the image. Someone who wants to remove it can.
- On plain backgrounds, it leaves a very light texture: a pure white differs by 5 levels out of 255 at most.
- Images more than 4 times longer than wide are refused by `markImage`.
- `verifyImage` proves that an image is yours only when the signature is `valid`. TrustMark is public: anyone can write your `WATERMARK_ID` into another image.
- When the time authority does not answer within 3 seconds, the image is signed without a trusted time, and a warning is logged.
- This Worker is a technical tool: it does not make an application compliant with the EU AI Act by itself.

---

## Deployment

- [Deployment Guide](https://andera.top/docs/base-worker/deployment/)
- Supports local, Docker, and cloud deployment.

---

## Useful Links

- [Andera Documentation](https://andera.top/docs/)
- [Base Worker Reference](https://andera.top/docs/base-worker/)
- [TrustMark](https://github.com/adobe/trustmark) and [c2pa-node](https://github.com/contentauth/c2pa-node-v2), published by Adobe and the Content Authenticity Initiative

---

## Contributing

Andera is open source and community-driven!
See [CONTRIBUTING.md](CONTRIBUTING.md) for repository guidelines, and [How to Contribute](https://andera.top/docs/contribute) for the project's philosophy and license.

---

## License

For license details, see the [LICENCE](LICENCE) file.
