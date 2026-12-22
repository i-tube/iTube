{{- define "itube.name" -}}
{{- .Release.Name | trunc 63 | trimSuffix "-" -}}
{{- end }}
{{- define "itube.selector" -}}
app.kubernetes.io/name: itube
app.kubernetes.io/instance: {{ .Release.Name | quote }}
{{- end }}
{{- define "itube.labels" -}}
{{ include "itube.selector" . }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end }}
