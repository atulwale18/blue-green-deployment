# Blue-Green Deployment using Kubernetes

A learning project demonstrating Blue-Green releases with Docker, Amazon ECR, Amazon EKS, Kubernetes Services, and Jenkins.

## How it works

- `app-blue` selects Pods labelled `slot: blue`.
- `app-green` selects Pods labelled `slot: green`.
- `app-service` is the production LoadBalancer Service. Its selector determines which environment receives user traffic.
- Jenkins builds and pushes an image, deploys it to the inactive environment, tests its health endpoint, and switches the production Service only after the test succeeds.
- The initial Blue deployment is created with `scripts/bootstrap.sh`.

## Repository structure

```text
.
├── app/
│   ├── Dockerfile
│   ├── package.json
│   └── server.js
├── k8s/
│   ├── deployment-template.yaml
│   ├── namespace.yaml
│   └── services.yaml
├── scripts/
│   └── bootstrap.sh
├── Jenkinsfile
├── .dockerignore
└── .gitignore
```

## Prerequisites

- AWS account and an EKS cluster
- AWS CLI and kubectl
- Docker on the Jenkins agent
- Jenkins agent with AWS CLI, kubectl, Docker access, and AWS/EKS permissions
- ECR repository named `blue-green-demo`

Use an EC2 IAM role or another secure credential method. Never commit AWS keys, kubeconfig files, passwords, or private keys.

## 1. Create ECR repository

```bash
export AWS_REGION=ap-south-1
export EKS_CLUSTER_NAME=YOUR_EKS_CLUSTER_NAME
aws ecr create-repository --repository-name blue-green-demo --region "$AWS_REGION"
export AWS_ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
export ECR_URI="$AWS_ACCOUNT_ID.dkr.ecr.$AWS_REGION.amazonaws.com/blue-green-demo"
```

## 2. Configure kubectl

```bash
aws eks update-kubeconfig --region "$AWS_REGION" --name "$EKS_CLUSTER_NAME"
kubectl get nodes
```

The Jenkins IAM identity must be authorized by the EKS cluster and have Kubernetes permissions to manage Deployments, Pods, Services, and Namespaces. It also needs ECR push permissions.

## 3. Build and push initial Blue image

```bash
aws ecr get-login-password --region "$AWS_REGION" |
  docker login --username AWS --password-stdin   "$AWS_ACCOUNT_ID.dkr.ecr.$AWS_REGION.amazonaws.com"

docker build --build-arg APP_VERSION=1.0.0 --build-arg DEPLOYMENT_COLOR=blue   -t "$ECR_URI:initial" ./app
docker push "$ECR_URI:initial"
```

## 4. Bootstrap the initial live environment

Run from the project root on a machine with working kubectl access:

```bash
chmod +x scripts/bootstrap.sh
AWS_REGION="$AWS_REGION" ECR_URI="$ECR_URI" IMAGE_TAG=initial APP_VERSION=1.0.0 ./scripts/bootstrap.sh
```

Get the external address:

```bash
kubectl -n blue-green get service app-service
```

Wait for the LoadBalancer hostname/IP, then test:

```bash
curl http://LOAD_BALANCER_ADDRESS/health
```

The initial active environment is Blue.

## 5. Push to GitHub

Create an empty GitHub repository, then run:

```bash
git init
git add .
git commit -m "Add Kubernetes blue-green deployment project"
git branch -M main
git remote add origin https://github.com/YOUR_GITHUB_USERNAME/YOUR_REPOSITORY.git
git push -u origin main
```

Clone on your server:

```bash
git clone https://github.com/YOUR_GITHUB_USERNAME/YOUR_REPOSITORY.git
cd YOUR_REPOSITORY
```

## 6. Configure Jenkins

Create a Pipeline job that loads the `Jenkinsfile` from this repository. Edit these values in `Jenkinsfile`:

```groovy
AWS_REGION = 'ap-south-1'
ECR_REPOSITORY = 'blue-green-demo'
EKS_CLUSTER_NAME = 'YOUR_REAL_EKS_CLUSTER_NAME'
```

The Jenkins agent needs Docker daemon access, AWS CLI, kubectl, ECR push permissions, EKS access, and Kubernetes RBAC permissions in the `blue-green` namespace.

Run the pipeline with `APP_VERSION=2.0.0`. It deploys to Green first, tests Green, and switches traffic only after a successful test. The next run deploys to Blue.

## 7. Verify deployment

```bash
kubectl -n blue-green get deployments,pods,services
kubectl -n blue-green get service app-service   -o jsonpath='{.spec.selector.slot}{"\\n"}'
curl http://LOAD_BALANCER_ADDRESS/health
```

## 8. Manual rollback

Switch production traffic to Blue:

```bash
kubectl -n blue-green patch service app-service --type=merge   -p '{"spec":{"selector":{"app":"blue-green-demo","slot":"blue"}}}'
```

Switch production traffic to Green:

```bash
kubectl -n blue-green patch service app-service --type=merge   -p '{"spec":{"selector":{"app":"blue-green-demo","slot":"green"}}}'
```

Verify the active selector and health response after switching.

## Notes

- This is a learning/demo project, not a production-ready release system.
- A working AWS Load Balancer Controller or supported LoadBalancer implementation is needed for an external address.
- The pipeline expects the initial Blue deployment and Services to exist. Run the bootstrap steps before the first Jenkins build.
- If the traffic-switch command has run but a later pipeline action fails, inspect the Service selector and manually roll back if needed.
