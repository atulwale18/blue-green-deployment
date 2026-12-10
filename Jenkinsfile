pipeline {
    agent any
    options {
        timestamps()
        disableConcurrentBuilds()
    }
    parameters {
        string(name: 'APP_VERSION', defaultValue: '2.0.0', description: 'Version shown by the app')
    }
    environment {
        AWS_REGION = 'ap-south-1'
        ECR_REPOSITORY = 'blue-green-demo'
        EKS_CLUSTER_NAME = 'REPLACE_WITH_YOUR_EKS_CLUSTER_NAME'
        K8S_NAMESPACE = 'blue-green'
    }
    stages {
        stage('Checkout') {
            steps { checkout scm }
        }
        stage('Validate tools and AWS identity') {
            steps {
                sh '''
                    set -eu
                    command -v docker
                    command -v aws
                    command -v kubectl
                    aws sts get-caller-identity
                '''
            }
        }
        stage('Build and push image') {
            steps {
                script {
                    env.AWS_ACCOUNT_ID = sh(
                        script: 'aws sts get-caller-identity --query Account --output text',
                        returnStdout: true
                    ).trim()
                    env.ECR_URI = "${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/${ECR_REPOSITORY}"
                    env.IMAGE_TAG = "${BUILD_NUMBER}"
                    env.IMAGE_URI = "${ECR_URI}:${IMAGE_TAG}"
                }
                sh '''
                    set -eu
                    aws ecr get-login-password --region "$AWS_REGION" |
                      docker login --username AWS --password-stdin                       "$AWS_ACCOUNT_ID.dkr.ecr.$AWS_REGION.amazonaws.com"
                    docker build --build-arg APP_VERSION="$APP_VERSION"                       --build-arg DEPLOYMENT_COLOR=green                       -t "$IMAGE_URI" ./app
                    docker push "$IMAGE_URI"
                '''
            }
        }
        stage('Connect to EKS') {
            steps {
                sh '''
                    set -eu
                    aws eks update-kubeconfig --region "$AWS_REGION" --name "$EKS_CLUSTER_NAME"
                    kubectl get nodes
                    kubectl get namespace "$K8S_NAMESPACE"
                '''
            }
        }
        stage('Deploy to inactive environment') {
            steps {
                script {
                    env.ACTIVE_SLOT = sh(
                        script: "kubectl -n ${K8S_NAMESPACE} get service app-service -o jsonpath='{.spec.selector.slot}'",
                        returnStdout: true
                    ).trim()
                    if (!(env.ACTIVE_SLOT in ['blue', 'green'])) {
                        error("Unexpected active slot '${env.ACTIVE_SLOT}'. Run scripts/bootstrap.sh first.")
                    }
                    env.TARGET_SLOT = (env.ACTIVE_SLOT == 'blue') ? 'green' : 'blue'
                    echo "Active: ${env.ACTIVE_SLOT}; target: ${env.TARGET_SLOT}"
                }
                sh '''
                    set -eu
                    sed -e "s|__SLOT__|$TARGET_SLOT|g"                         -e "s|__IMAGE__|$IMAGE_URI|g"                         -e "s|__APP_VERSION__|$APP_VERSION|g"                         k8s/deployment-template.yaml | kubectl apply -f -
                    kubectl -n "$K8S_NAMESPACE" rollout status                       "deployment/app-$TARGET_SLOT" --timeout=180s
                '''
            }
        }
        stage('Smoke test inactive environment') {
            steps {
                sh '''
                    set -eu
                    TEST_POD="smoke-test-${BUILD_NUMBER}"
                    kubectl -n "$K8S_NAMESPACE" run "$TEST_POD"                       --image=curlimages/curl:8.10.1                       --restart=Never                       --command -- sh -c                       "for i in 1 2 3 4 5 6 7 8 9 10; do curl -fsS http://app-${TARGET_SLOT}/health && exit 0; sleep 3; done; exit 1"
                    kubectl -n "$K8S_NAMESPACE" wait                       --for=jsonpath='{.status.phase}'=Succeeded                       "pod/$TEST_POD" --timeout=60s
                    kubectl -n "$K8S_NAMESPACE" logs "$TEST_POD"
                    kubectl -n "$K8S_NAMESPACE" delete pod "$TEST_POD" --ignore-not-found
                '''
            }
        }
        stage('Switch production traffic') {
            steps {
                sh '''
                    set -eu
                    kubectl -n "$K8S_NAMESPACE" patch service app-service                       --type=merge                       -p "{\\"spec\\":{\\"selector\\":{\\"app\\":\\"blue-green-demo\\",\\"slot\\":\\"$TARGET_SLOT\\"}}}"
                    kubectl -n "$K8S_NAMESPACE" get service app-service                       -o jsonpath='{.spec.selector.slot}{"\\n"}'
                '''
            }
        }
    }
    post {
        success { echo 'Blue-Green deployment completed successfully.' }
        failure { echo 'Pipeline failed. Verify the active Service selector before retrying.' }
        always { sh 'docker image prune -f || true' }
    }
}
