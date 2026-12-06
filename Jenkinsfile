// Список развёртываемых сервисов (каждый собирается в отдельный образ)
def SERVICES = ['inventory-service', 'order-service', 'api-gateway']

pipeline {
  agent any
  environment {
    // адрес реестра образов, например registry.example.com/shop
    REGISTRY = credentials('registry-url')
    TAG      = "${env.GIT_COMMIT?.take(7) ?: 'dev'}"
  }
  options { timestamps(); disableConcurrentBuilds() }

  stages {
    stage('Install') {
      agent { docker { image 'node:22-alpine'; reuseNode true } }
      steps { sh 'npm run install:all' }
    }
    stage('Typecheck') {
      agent { docker { image 'node:22-alpine'; reuseNode true } }
      steps { sh 'npm run typecheck' }
    }
    stage('Test') {
      agent { docker { image 'node:22-alpine'; reuseNode true } }
      steps { sh 'npm test' }
    }
    stage('Build images') {
      steps {
        script {
          SERVICES.each { s ->
            def img = "${REGISTRY}/${s}"
            sh "docker build -t ${img}:${TAG} -t ${img}:latest services/${s}"
          }
        }
      }
    }
    stage('Push') {
      when { branch 'main' }
      steps {
        withCredentials([usernamePassword(credentialsId: 'registry-creds',
                         usernameVariable: 'U', passwordVariable: 'P')]) {
          sh 'echo "$P" | docker login -u "$U" --password-stdin ${REGISTRY%%/*}'
          script {
            SERVICES.each { s -> sh "docker push ${REGISTRY}/${s}:${TAG}" }
          }
        }
      }
    }
    stage('Deploy to Kubernetes') {
      when { branch 'main' }
      steps {
        withCredentials([file(credentialsId: 'kubeconfig', variable: 'KUBECONFIG')]) {
          sh '''
            kubectl apply -f k8s/namespace.yaml -f k8s/mongo.yaml
            for s in inventory-service order-service api-gateway; do
              sed "s#IMAGE_PREFIX#${REGISTRY}#g; s#IMAGE_TAG#${TAG}#g" \\
                k8s/$s.yaml | kubectl apply -f -
            done
            kubectl apply -f k8s/ingress.yaml
            for s in inventory-service order-service api-gateway; do
              kubectl -n shop rollout status deploy/$s --timeout=120s
            done
          '''
        }
      }
    }
  }
  post { always { cleanWs() } }
}
