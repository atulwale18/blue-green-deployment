#!/usr/bin/env bash
set -euo pipefail
: "${AWS_REGION:?Set AWS_REGION}"
: "${ECR_URI:?Set ECR_URI (full ECR repository URI)}"
IMAGE_TAG="${IMAGE_TAG:-initial}"
APP_VERSION="${APP_VERSION:-1.0.0}"
IMAGE="${ECR_URI}:${IMAGE_TAG}"

kubectl apply -f k8s/namespace.yaml
kubectl apply -f k8s/services.yaml
sed -e 's|__SLOT__|blue|g' \
    -e "s|__IMAGE__|${IMAGE}|g" \
    -e "s|__APP_VERSION__|${APP_VERSION}|g" \
    k8s/deployment-template.yaml | kubectl apply -f -
kubectl -n blue-green rollout status deployment/app-blue --timeout=180s
echo "Bootstrap complete. Blue is active."
kubectl -n blue-green get deployments,pods,services
