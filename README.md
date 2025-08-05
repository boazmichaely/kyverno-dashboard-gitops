# Kyverno Dashboard GitOps

A lightweight, dynamic dashboard for visualizing Kyverno policy compliance in OpenShift/Kubernetes clusters.

## 🏗️ Architecture

- **Frontend**: Vanilla HTML/JS/CSS (no React complexity)
- **Backend**: Simple Node.js + Express API
- **Data**: Live Kubernetes API calls to PolicyReports and Policies
- **Build**: Podman + GitHub Container Registry
- **Deploy**: Kustomize + OpenShift

## 📊 Features

- **📈 Real-time Compliance**: Live policy compliance metrics
- **🎯 Dual Views**: Resource-centric and Policy-centric reporting
- **🔗 OpenShift Integration**: Direct links to console resources
- **⚡ Auto-refresh**: Updates every 30 seconds
- **🛡️ Security**: RBAC-enabled, non-root container

## 🚀 Quick Start

### 1. Build Container Image

```bash
# Build with podman
podman build -t ghcr.io/YOUR_USERNAME/kyverno-dashboard:latest .

# Push to GitHub Container Registry
podman push ghcr.io/YOUR_USERNAME/kyverno-dashboard:latest
```

### 2. Deploy to OpenShift

```bash
# Update image reference in kustomization.yaml
sed -i 's/USERNAME/YOUR_USERNAME/g' k8s/base/kustomization.yaml

# Deploy with kustomize
oc apply -k k8s/base
```

### 3. Access Dashboard

```bash
# Get route URL
oc get route kyverno-dashboard -n boaz-1 -o jsonpath='{.spec.host}'
```

## 📂 Project Structure

```
├── src/
│   ├── frontend/          # Static web assets
│   │   ├── index.html     # Main dashboard HTML
│   │   ├── styles.css     # Dashboard styling
│   │   └── app.js         # Dynamic JavaScript
│   └── backend/           # Node.js API server
│       ├── server.js      # Express server + K8s integration
│       └── package.json   # Dependencies
├── k8s/                   # Kubernetes manifests
│   └── base/
│       ├── deployment.yaml    # Deployment + Service + Route
│       ├── rbac.yaml         # ServiceAccount + ClusterRole
│       └── kustomization.yaml # Kustomize config
├── Containerfile         # Container build instructions
└── README.md             # This file
```

## 🔑 Required Permissions

The dashboard needs read access to:
- `wgpolicyk8s.io/policyreports` - Policy compliance data
- `kyverno.io/clusterpolicies` - Cluster-wide policies
- `kyverno.io/policies` - Namespace policies
- `core/pods` - Pod information for resource mapping

## 📈 Dashboard Views

### 📊 Resource-Centric View
- **Focus**: "How compliant is my application?"
- **Shows**: Each resource with all policies affecting it
- **Best for**: Application teams checking their compliance

### 🎯 Policy-Centric View  
- **Focus**: "What is this policy catching?"
- **Shows**: Each policy with all resources it affects
- **Best for**: Security teams auditing policy effectiveness

## 🔄 GitOps Workflow (Future)

1. **Code Change** → Git Repository
2. **Build Trigger** → Tekton Pipeline
3. **Image Build** → GitHub Container Registry
4. **Deploy Trigger** → ArgoCD
5. **Application Update** → OpenShift Cluster

## 🛠️ Development

### Local Development

```bash
# Install dependencies
cd src/backend && npm install

# Run development server (requires kubeconfig)
npm run dev
```

### Testing the API

```bash
# Health check
curl http://localhost:8080/api/health

# Get policy reports
curl http://localhost:8080/api/policyreports

# Get policies
curl http://localhost:8080/api/policies
```

## 🔒 Security Notes

- Container runs as non-root user (nodejs:1001)
- Read-only filesystem where possible
- Minimal container dependencies
- RBAC with least-privilege access
- Secure defaults for OpenShift SCC compliance

## 📝 License

MIT License - see LICENSE file for details.
