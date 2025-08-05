# Multi-stage build for lightweight Node.js app
FROM node:18-alpine AS builder

# Set working directory
WORKDIR /app

# Copy package files first for better caching
COPY src/backend/package*.json ./

# Install dependencies
RUN npm install --production

# Production image
FROM node:18-alpine

# Create app user for security
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001

# Set working directory
WORKDIR /app

# Copy dependencies from builder
COPY --from=builder /app/node_modules ./node_modules

# Copy application source files
COPY src/backend/server.js ./
COPY src/backend/package.json ./

# Copy frontend files to be served as static content
COPY src/frontend/ ./frontend/

# Change ownership to nodejs user
RUN chown -R nodejs:nodejs /app

# Switch to non-root user
USER nodejs

# Expose port
EXPOSE 8080

# Start the application
CMD ["node", "server.js"]
