#!/bin/bash

# Docker Push Script for LocalStation
# This script builds and pushes the Docker image to Docker Hub

# Get Docker Hub username from argument, environment variable, or prompt
if [ -n "$1" ]; then
    DOCKER_USERNAME="$1"
elif [ -n "${DOCKER_USERNAME}" ]; then
    DOCKER_USERNAME="${DOCKER_USERNAME}"
else
    read -p "Enter your Docker Hub username: " DOCKER_USERNAME
    if [ -z "${DOCKER_USERNAME}" ]; then
        echo "Error: Docker Hub username is required"
        exit 1
    fi
fi

IMAGE_NAME="localstation"
VERSION="${VERSION:-latest}"

# Full image tag
IMAGE_TAG="${DOCKER_USERNAME}/${IMAGE_NAME}:${VERSION}"

echo "Building Docker image: ${IMAGE_TAG}"

# Build the Docker image
docker build -t "${IMAGE_TAG}" .

if [ $? -ne 0 ]; then
    echo "Error: Docker build failed"
    exit 1
fi

echo "Successfully built ${IMAGE_TAG}"

# Login to Docker Hub (if not already logged in)
echo "Logging into Docker Hub..."
docker login

if [ $? -ne 0 ]; then
    echo "Error: Docker login failed"
    exit 1
fi

# Push the image
echo "Pushing ${IMAGE_TAG} to Docker Hub..."
docker push "${IMAGE_TAG}"

if [ $? -ne 0 ]; then
    echo "Error: Docker push failed"
    exit 1
fi

echo "Successfully pushed ${IMAGE_TAG} to Docker Hub"

# Also tag and push as 'latest' if a specific version was provided
if [ "${VERSION}" != "latest" ]; then
    LATEST_TAG="${DOCKER_USERNAME}/${IMAGE_NAME}:latest"
    echo "Tagging as ${LATEST_TAG}"
    docker tag "${IMAGE_TAG}" "${LATEST_TAG}"
    docker push "${LATEST_TAG}"
    echo "Successfully pushed ${LATEST_TAG} to Docker Hub"
fi
