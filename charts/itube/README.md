# iTube Helm chart

Installs a non-root Deployment and ClusterIP Service. Ingress is off by default. Set `ingress.enabled=true`, `ingress.host`, `ingress.className` and `ingress.tlsSecretName` to use an existing ingress controller and TLS secret. The image tag defaults to the chart app version.

See the [installation guide](https://github.com/i-tube/iTube/blob/main/docs/install.md) and [values](values.yaml).
