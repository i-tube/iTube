<p align="center"><img src="public/192.png" width="72" alt=""></p>
<h1 align="center">iTube</h1>
<p align="center">A self-hosted YouTube client for iPhone and the web.</p>
<p align="center"><a href="https://i-tube.github.io/">Screenshots</a> · <a href="docs/install.md">Install</a> · <a href="docs/guide.md">User guide</a> · <a href="https://github.com/i-tube/iTube/releases">Releases</a></p>

Browse as a guest or connect YouTube for your subscriptions and personalized feed. Watch with native HLS on Safari, search transcripts, queue playlists and skip sponsored segments.

[Home server with Docker Compose](docs/install.md#home-server-with-docker-compose) · [Kubernetes with Helm](docs/install.md#kubernetes-with-helm)

## Quick start

```sh
docker run --rm -p 127.0.0.1:8080:8080 ghcr.io/i-tube/itube:1.20.1
```

Open [localhost:8080](http://localhost:8080) and choose **Continue as guest**. If registry access is restricted, use the [downloadable image](docs/install.md#downloadable-packages). For iPhone, [serve over HTTPS](docs/install.md) and add the site to your Home Screen.

The browser plays media directly from Google. A stateless relay forwards selected requests, including sign-in. Only use a server you trust. See [operations and privacy](docs/operations.md).

[MIT](LICENSE) · Independent of YouTube and Google. Uses unofficial APIs that can change.
