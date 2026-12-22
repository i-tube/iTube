# Install iTube

[User guide](guide.md) · [Operations and privacy](operations.md) · [Release files](https://github.com/i-tube/iTube/releases/latest)

iTube serves a web app and its relay from one container. It needs no database, persistent volume or application secrets. Use a dedicated hostname with the app at the root path.

## Docker

```sh
docker run -d --name itube --restart unless-stopped \
  --read-only --cap-drop ALL \
  -p 127.0.0.1:8080:8080 ghcr.io/i-tube/itube:1.20.0
curl -I http://127.0.0.1:8080/
```

Open [localhost:8080](http://localhost:8080) on the same machine. The image supports Linux on AMD64 and ARM64. For an update, pull the new tag, stop and remove the old container, and rerun with the new tag. Keep the hostname unchanged to retain browser data.

## Kubernetes with Helm

Use Helm 3.8 or newer and a configured Kubernetes context. The default Service is internal to the cluster.

```sh
helm upgrade --install itube oci://ghcr.io/i-tube/charts/itube \
  --version 1.20.0 --namespace itube --create-namespace --wait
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
skopeo copy oci-archive:itube-1.20.0.oci.tar:1.20.0 docker-daemon:itube:1.20.0
docker run --rm -p 127.0.0.1:8080:8080 itube:1.20.0
```

To use a local chart and a registry you control, copy the image with `skopeo copy --all oci-archive:itube-1.20.0.oci.tar:1.20.0 docker://registry.example.org/itube:1.20.0`. Then run `helm upgrade --install itube ./itube-1.20.0.tgz --set image.repository=registry.example.org/itube`.

## HTTPS and iPhone

1. Proxy the entire origin to port 8080. Forward GET and POST, preserve compression headers and never cache `/relay` or `/diagnostics`. Avoid recording request bodies.
2. Use a trusted certificate. Apply access controls or rate limits to the relay before exposing it beyond your network. Anyone who can reach the app can use the relay. Review [the trust model](operations.md).
3. Open the HTTPS address in Safari. Choose **Share → Add to Home Screen**, launch the installed app, then choose guest mode or sign in there.

## Build from source

Use Node.js 24. Run `npm ci` and `npm run dev` for localhost. To build your own container run `docker build -t itube:local .` from the repository root.
