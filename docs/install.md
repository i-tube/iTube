# Install iTube

[User guide](guide.md) · [Operations and privacy](operations.md) · [Release files](https://github.com/i-tube/iTube/releases/latest)

iTube serves a web app and its relay from one container. It needs no database, persistent volume or application secrets. Use a dedicated hostname with the app at the root path.

## Docker

```sh
docker run -d --name itube --restart unless-stopped \
  --read-only --cap-drop ALL \
  -p 127.0.0.1:8080:8080 ghcr.io/i-tube/itube:1.38.0
curl -I http://127.0.0.1:8080/
```

Open [localhost:8080](http://localhost:8080) on the same machine. The image supports Linux on AMD64 and ARM64. For an update, pull the new tag, stop and remove the old container, and rerun with the new tag. Keep the hostname unchanged to retain browser data.

## Home server with Docker Compose

This example works on a Linux PC, a 64-bit Raspberry Pi or a NAS with Docker Compose. It keeps iTube on the host's loopback interface. No Kubernetes, database or Google developer account is required.

Save [compose.yaml](../examples/compose.yaml) in a new directory. From that directory run

```sh
docker compose up -d
docker compose ps
curl -I http://127.0.0.1:8080/
```

On the same computer, open [localhost:8080](http://localhost:8080) to browse as a guest. For a headless server, run `ssh -L 8080:127.0.0.1:8080 user@your-server` on your laptop. Leave the session open and visit that same address on the laptop.

### Use an iPhone on your home Wi-Fi

For a LAN-only setup, install [Caddy](https://caddyserver.com/docs/install) on the same host as Docker. Replace the example address with the server's reserved LAN address. Add this site to the Caddyfile and reload Caddy.

```caddyfile
https://192.168.1.50 {
    bind 192.168.1.50
    tls internal
    reverse_proxy 127.0.0.1:8080
}
```

- Allow HTTPS only from your trusted LAN. Leave router port forwarding off. Anyone with access can use the relay.
- For a private certificate, securely transfer only [Caddy's public root certificate](https://caddyserver.com/docs/automatic-https#local-https) from your server to the phone. Follow [Apple's certificate trust instructions](https://support.apple.com/en-us/102390). Trusting a root affects the entire device. Only do this for a CA you control. If you already host HTTPS sites, you can instead point a dedicated hostname with a trusted certificate at the same loopback port.
- In Safari visit `https://192.168.1.50` using your server's address, then choose **Share → Add to Home Screen**. Launch the installed app before signing in. The phone's localhost points to the phone itself.

To upgrade, change the image version in `compose.yaml`, then run `docker compose pull && docker compose up -d`. Run `docker compose down` to stop and remove the container. Account data stays in the browser.

## Kubernetes with Helm

Use Helm 3.8 or newer and a configured Kubernetes context. The default Service is internal to the cluster.

```sh
helm upgrade --install itube oci://ghcr.io/i-tube/charts/itube \
  --version 1.38.0 --namespace itube --create-namespace --wait
kubectl -n itube port-forward service/itube 8080:8080
```

For ingress, supply your own DNS record, ingress controller and TLS secret in the release namespace. Save the following in `values.yaml` and add `-f values.yaml` to the Helm command.

```yaml
ingress:
  enabled: true
  className: nginx
  host: video.example.org
  tlsSecretName: itube-tls
```

See [chart values](../charts/itube/values.yaml) for replicas, resources, registry credentials and image overrides. The chart installs no access control or DNS records.

## Downloadable packages

Use this method if registry pulls require authentication. The release files are public and can be downloaded without a GitHub account.

Each [release](https://github.com/i-tube/iTube/releases) includes a multi-platform OCI image archive, the packaged chart and SHA-256 checksums. Download all three files from the same release. Verify them and import the image with Skopeo. Select the version tag after the archive name because the archive contains multiple references.

```sh
sha256sum -c SHA256SUMS
skopeo copy oci-archive:itube-1.38.0.oci.tar:1.38.0 docker-daemon:itube:1.38.0
docker run --rm -p 127.0.0.1:8080:8080 itube:1.38.0
```

To use a local chart and a registry you control, copy the image with `skopeo copy --all oci-archive:itube-1.38.0.oci.tar:1.38.0 docker://registry.example.org/itube:1.38.0`. Then run `helm upgrade --install itube ./itube-1.38.0.tgz --set image.repository=registry.example.org/itube`.

## HTTPS and iPhone

1. Proxy the entire origin to port 8080. Forward GET and POST, preserve compression headers and never cache `/relay` or `/diagnostics`. Avoid recording request bodies.
2. Use a trusted certificate. Apply access controls or rate limits to the relay before exposing it beyond your network. Anyone who can reach the app can use the relay. Review [the trust model](operations.md).
3. Open the HTTPS address in Safari. Choose **Share → Add to Home Screen**, launch the installed app, then browse as a guest or sign in there.

## Build from source

Use Node.js 24. Run `npm ci` and `npm run dev` for localhost. To build your own container run `docker build -t itube:local .` from the repository root.

## Optional WebDAV backups

Manual encrypted backup sync is off by default. Local encrypted file import and export work without a WebDAV service. To enable remote copies, set the container environment variable `ITUBE_WEBDAV_ORIGIN` to one trusted HTTPS origin such as `https://files.example.org`. In Helm use `--set-string webdavOrigin=https://files.example.org`. Exclude paths, credentials and trailing slashes. Restart the container and reload the client. This origin becomes public in the content security policy and at `/webdav-origin`.

Configure a private file on that origin with GET, PUT, OPTIONS, conditional writes and strong ETags. Allow CORS from the exact iTube origin, including Authorization, Content-Type, If-Match and If-None-Match headers. Expose ETag on reads. Avoid redirects and use a dedicated app password with access limited to the intended folder. The browser sends the encrypted file and WebDAV authorization directly to this server. iTube never proxies these requests. A server without readable strong ETags can accept new files but the client will not overwrite existing copies.

Manual sync uses the same allowed WebDAV origin as encrypted backups. Provide a separate file per profile, enable conditional PUT with If-Match and If-None-Match, and expose strong ETags to the browser. See [Sync two devices](guide.md#sync-two-devices). Leaving the origin unset disables remote transfers.
