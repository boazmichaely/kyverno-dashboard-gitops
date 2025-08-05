const express = require('express');
const k8s = require('@kubernetes/client-node');
const path = require('path');


// ============================================================================
// CONFIGURATION & ENVIRONMENT VARIABLES
// ============================================================================

/**
 * Server configuration loaded from environment variables with sensible defaults.
 * All configuration should be externalized to support different environments.
 */
const CONFIG = {
  // Server settings
  PORT: process.env.PORT || 8080,
  NODE_ENV: process.env.NODE_ENV || "development",
  
  // Kubernetes settings
  DEFAULT_NAMESPACE: process.env.DEFAULT_NAMESPACE || "default",
  KUBECONFIG_PATH: process.env.KUBECONFIG_PATH || undefined,
  
  // Logging settings
  LOG_LEVEL: process.env.LOG_LEVEL || "info",
  ENABLE_REQUEST_LOGGING: process.env.ENABLE_REQUEST_LOGGING === "true",
};
const app = express();
const port = process.env.PORT || 8080;

// Kubernetes client setup
const kc = new k8s.KubeConfig();
kc.loadFromDefault();
const customApi = kc.makeApiClient(k8s.CustomObjectsApi);
const coreApi = kc.makeApiClient(k8s.CoreV1Api);


// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Safely gets a namespace parameter from request, with fallback to default.
 * Validates namespace name to prevent injection attacks.
 * 
 * @param {Object} req - Express request object
 * @returns {string} - Validated namespace name
 */
function getNamespaceFromRequest(req) {
  const namespace = req.query.namespace || req.params.namespace || CONFIG.DEFAULT_NAMESPACE;
  
  // Basic validation for Kubernetes namespace naming rules
  if (!/^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/.test(namespace)) {
    throw new Error(`Invalid namespace name: ${namespace}`);
  }
  
  return namespace;
}
// Serve static files
app.use(express.static(path.join(__dirname, '../frontend')));

// API Routes
app.get('/api/health', (req, res) => {
  res.json({ status: 'healthy', timestamp: new Date().toISOString() });
});

app.get('/api/policyreports', async (req, res) => {
  try {
    const namespace = getNamespaceFromRequest(req);
    
    // Get PolicyReports
    const reports = await customApi.listNamespacedCustomObject(
      'wgpolicyk8s.io',
      'v1alpha2', 
      namespace,
      'policyreports'
    );
    
    // Get Pods for resource mapping
    const pods = await coreApi.listNamespacedPod(namespace);
    
    // Process and combine data
    const processedData = processReportsData(reports.body.items, pods.body.items);
    
    res.json(processedData);
  } catch (error) {
    console.error('Error fetching policy reports:', error);
    res.status(500).json({ error: 'Failed to fetch policy reports' });
  }
});

app.get('/api/policies', async (req, res) => {
  try {
    // Get ClusterPolicies
    const clusterPolicies = await customApi.listClusterCustomObject(
      'kyverno.io',
      'v1',
      'clusterpolicies'
    );
    
    // Get Namespace Policies
    const namespace = getNamespaceFromRequest(req);
    const namespacePolicies = await customApi.listNamespacedCustomObject(
      'kyverno.io',
      'v1',
      namespace,
      'policies'
    );
    
    const processedPolicies = processPoliciesData(
      clusterPolicies.body.items,
      namespacePolicies.body.items
    );
    
    res.json(processedPolicies);
  } catch (error) {
    console.error('Error fetching policies:', error);
    res.status(500).json({ error: 'Failed to fetch policies' });
  }
});

function processReportsData(reports, pods) {
  const resourceMap = new Map();
  
  // Create pod name mapping
  const podMap = new Map();
  pods.forEach(pod => {
    podMap.set(pod.metadata.name, {
      name: pod.metadata.name,
      type: pod.metadata.labels?.app || 'Unknown',
      status: pod.status.phase
    });
  });
  
  // Process each policy report
  reports.forEach(report => {
    if (!report.results) return;
    
    const resourceName = getResourceNameFromReport(report);
    if (!resourceName) return;
    
    if (!resourceMap.has(resourceName)) {
      resourceMap.set(resourceName, {
        name: resourceName,
        type: podMap.get(resourceName)?.type || 'Pod',
        status: podMap.get(resourceName)?.status || 'Unknown',
        pass: 0,
        fail: 0,
        results: []
      });
    }
    
    const resource = resourceMap.get(resourceName);
    
    report.results.forEach(result => {
      resource.results.push({
        result: result.result,
        category: result.category || getCategory(result.policy),
        message: result.message,
        policy: result.policy,
        rule: result.rule,
        severity: result.severity || null,
        scored: result.scored,
        source: result.source,
        timestamp: result.timestamp || report.metadata.creationTimestamp,
        reportId: report.metadata.name
      });
      
      if (result.result === 'pass') {
        resource.pass++;
      } else {
        resource.fail++;
      }
    });
  });
  
  // Calculate compliance for each resource
  const resources = Array.from(resourceMap.values()).map(resource => {
    const total = resource.pass + resource.fail;
    const compliance = total > 0 ? Math.round((resource.pass / total) * 100) : 0;
    
    return {
      ...resource,
      compliance,
      status: resource.fail === 0 ? 'PASS' : (resource.pass === 0 ? 'FAIL' : 'MIXED')
    };
  });
  
  return { resources, summary: calculateSummary(resources) };
}

function processPoliciesData(clusterPolicies, namespacePolicies) {
  const policies = [];
  
  // Process cluster policies
  clusterPolicies.forEach(policy => {
    policies.push({
      name: policy.metadata.name,
      scope: 'Cluster',
      mode: getValidationFailureAction(policy.spec),
      status: policy.status?.ready ? 'READY' : 'NOT_READY',
      description: policy.metadata.annotations?.['policies.kyverno.io/description'] || 'No description',
      category: policy.metadata.annotations?.['policies.kyverno.io/category'] || 'Other'
    });
  });
  
  // Process namespace policies
  namespacePolicies.forEach(policy => {
    policies.push({
      name: policy.metadata.name,
      scope: policy.metadata.namespace,
      mode: getValidationFailureAction(policy.spec),
      status: policy.status?.ready ? 'READY' : 'NOT_READY',
      description: policy.metadata.annotations?.['policies.kyverno.io/description'] || 'No description',
      category: policy.metadata.annotations?.['policies.kyverno.io/category'] || 'Other'
    });
  });
  
  return policies;
}

function getResourceNameFromReport(report) {
  // Extract resource name from owner references or report name
  if (report.metadata.ownerReferences && report.metadata.ownerReferences.length > 0) {
    return report.metadata.ownerReferences[0].name;
  }
  return null;
}

function getCategory(policyName) {
  if (policyName.includes('disallow-host') || policyName.includes('disallow-privileged')) {
    return 'Pod Security Standards (Baseline)';
  }
  if (policyName.includes('dev-team') || policyName.includes('team')) {
    return 'Team Governance';
  }
  return 'Other';
}

function getValidationFailureAction(spec) {
  if (spec.validationFailureAction === 'enforce') return 'Enforce';
  return 'Audit';
}

function calculateSummary(resources) {
  const totalResults = resources.reduce((sum, r) => sum + r.pass + r.fail, 0);
  const totalPass = resources.reduce((sum, r) => sum + r.pass, 0);
  const overallCompliance = totalResults > 0 ? Math.round((totalPass / totalResults) * 100) : 0;
  
  return {
    totalResources: resources.length,
    totalResults,
    totalPass,
    totalFail: totalResults - totalPass,
    overallCompliance
  };
}

// Start server
app.listen(CONFIG.PORT, () => {
  console.log(`Kyverno Dashboard API server running on port ${CONFIG.PORT}`);
});
