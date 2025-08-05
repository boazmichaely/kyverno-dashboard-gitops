// Global state
let currentData = {
    resources: [],
    policies: [],
    summary: {}
};

// Initialize dashboard
document.addEventListener('DOMContentLoaded', function() {
    loadDashboardData();
    
    // Auto-refresh every 30 seconds
    setInterval(loadDashboardData, 30000);
});

// Main data loading function
async function loadDashboardData() {
    showLoading(true);
    updateTimestamp();
    
    try {
        // Load policies and reports in parallel
        const [policiesResponse, reportsResponse] = await Promise.all([
            fetch('/api/policies'),
            fetch('/api/policyreports')
        ]);
        
        if (!policiesResponse.ok || !reportsResponse.ok) {
            throw new Error('Failed to fetch data');
        }
        
        const policies = await policiesResponse.json();
        const reports = await reportsResponse.json();
        
        // Update global state
        currentData.policies = policies;
        currentData.resources = reports.resources;
        currentData.summary = reports.summary;
        
        // Update UI
        updateSummaryCards();
        updatePoliciesTable();
        updateResourcesTable();
        updatePolicyReportsTable();
        
    } catch (error) {
        console.error('Error loading dashboard data:', error);
        showError('Failed to load dashboard data');
    } finally {
        showLoading(false);
    }
}

function updateSummaryCards() {
    const { summary } = currentData;
    
    // Overall compliance
    const compliance = summary.overallCompliance || 0;
    document.getElementById('overallCompliance').textContent = `${compliance}%`;
    document.getElementById('complianceText').textContent = `${compliance}% Compliant`;
    document.getElementById('complianceFill').style.width = `${compliance}%`;
    document.getElementById('complianceSummary').textContent = 
        `${summary.totalPass || 0} passes out of ${summary.totalResults || 0} total checks`;
    
    // Policy types
    const clusterPolicies = currentData.policies.filter(p => p.scope === 'Cluster').length;
    const namespacePolicies = currentData.policies.filter(p => p.scope !== 'Cluster').length;
    
    document.getElementById('policyCount').textContent = `${clusterPolicies}+${namespacePolicies}`;
    document.getElementById('policyBreakdown').innerHTML = 
        `${clusterPolicies} cluster policies<br>${namespacePolicies} namespace policies`;
}

function updatePoliciesTable() {
    const tbody = document.getElementById('policiesTableBody');
    tbody.innerHTML = '';
    
    currentData.policies.forEach(policy => {
        const row = document.createElement('tr');
        row.innerHTML = `
            <td><a href="#" onclick="viewPolicy('${policy.name}', '${policy.scope}')" class="policy-link">${policy.name}</a></td>
            <td><span class="policy-scope">${policy.scope}</span></td>
            <td>${policy.mode}</td>
            <td><span class="status-cell ${getStatusClass(policy.status)}">${policy.status}</span></td>
            <td>${policy.description}</td>
        `;
        tbody.appendChild(row);
    });
}

function updateResourcesTable() {
    const tbody = document.getElementById('resourcesTableBody');
    tbody.innerHTML = '';
    
    currentData.resources.forEach(resource => {
        const row = document.createElement('tr');
        row.className = 'expandable-row';
        row.onclick = () => toggleResourceDetails(resource.name);
        
        row.innerHTML = `
            <td>
                <span class="expand-icon" id="icon-${resource.name}">▶</span>
                <strong>${resource.name}</strong>
            </td>
            <td><span class="resource-type">${resource.type}</span></td>
            <td style="color: #48bb78; font-weight: bold;">${resource.pass}</td>
            <td style="color: #f56565; font-weight: bold;">${resource.fail}</td>
            <td>
                <div class="compliance-bar-small">
                    <div class="compliance-fill-small" style="width: ${resource.compliance}%; background: ${getComplianceColor(resource.compliance)};"></div>
                    <div class="compliance-text-small">${resource.compliance}%</div>
                </div>
            </td>
            <td><span class="status-cell ${getStatusClass(resource.status)}">${resource.status}</span></td>
        `;
        
        tbody.appendChild(row);
        
        // Add details row
        const detailsRow = document.createElement('tr');
        detailsRow.innerHTML = `
            <td colspan="6">
                <div class="resource-details" id="details-${resource.name}">
                    <h4>PolicyReport Results for ${resource.name}:</h4>
                    <table class="policy-details-table">
                        <thead>
                            <tr>
                                <th>Result</th>
                                <th>Category</th>
                                <th>Message</th>
                                <th>Policy</th>
                                <th>Severity</th>
                                <th>Rule</th>
                                <th>Scored</th>
                                <th>Source</th>
                                <th>Timestamp</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${resource.results.map(result => `
                                <tr>
                                    <td class="result-icon ${result.result === 'pass' ? 'result-pass' : 'result-fail'}">
                                        ${result.result === 'pass' ? '✅' : '❌'}
                                    </td>
                                    <td>${result.category}</td>
                                    <td class="message-cell">${result.message}</td>
                                    <td>${result.policy}</td>
                                    <td class="severity-cell">
                                        ${result.severity ? `<span class="severity-medium">${result.severity}</span>` : '-'}
                                    </td>
                                    <td>${result.rule}</td>
                                    <td>${result.scored}</td>
                                    <td>${result.source}</td>
                                    <td><a href="#" onclick="viewRawReport('${result.reportId}')" class="report-link timestamp">${formatTimestamp(result.timestamp)}</a></td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            </td>
        `;
        tbody.appendChild(detailsRow);
    });
}

function updatePolicyReportsTable() {
    // Group results by policy
    const policyGroups = {};
    
    currentData.resources.forEach(resource => {
        resource.results.forEach(result => {
            if (!policyGroups[result.policy]) {
                policyGroups[result.policy] = {
                    name: result.policy,
                    category: result.category,
                    results: [],
                    pass: 0,
                    fail: 0
                };
            }
            
            policyGroups[result.policy].results.push({
                ...result,
                resourceName: resource.name
            });
            
            if (result.result === 'pass') {
                policyGroups[result.policy].pass++;
            } else {
                policyGroups[result.policy].fail++;
            }
        });
    });
    
    const tbody = document.getElementById('policiesReportTableBody');
    tbody.innerHTML = '';
    
    Object.values(policyGroups).forEach(policy => {
        const total = policy.pass + policy.fail;
        const compliance = total > 0 ? Math.round((policy.pass / total) * 100) : 0;
        const status = policy.fail === 0 ? 'PASS' : (policy.pass === 0 ? 'FAIL' : 'MIXED');
        
        const row = document.createElement('tr');
        row.className = 'expandable-row';
        row.onclick = () => togglePolicyDetails(policy.name);
        
        // Get unique affected resources
        const affectedResources = [...new Set(policy.results.map(r => r.resourceName))];
        
        row.innerHTML = `
            <td>
                <span class="expand-icon" id="policy-icon-${policy.name}">▶</span>
                <strong><a href="#" onclick="viewPolicy('${policy.name}', 'cluster')" class="policy-link">${policy.name}</a></strong>
            </td>
            <td><span class="policy-category ${getCategoryClass(policy.category)}">${policy.category}</span></td>
            <td>
                <div class="resource-list">
                    ${affectedResources.map(resource => {
                        const resourceResults = policy.results.filter(r => r.resourceName === resource);
                        const hasFailure = resourceResults.some(r => r.result !== 'pass');
                        return `<span class="resource-item">${resource} ${hasFailure ? '❌' : '✅'}</span>`;
                    }).join('')}
                </div>
            </td>
            <td style="color: #48bb78; font-weight: bold;">${policy.pass}</td>
            <td style="color: #f56565; font-weight: bold;">${policy.fail}</td>
            <td>
                <div class="compliance-bar-small">
                    <div class="compliance-fill-small" style="width: ${compliance}%; background: ${getComplianceColor(compliance)};"></div>
                    <div class="compliance-text-small">${compliance}%</div>
                </div>
            </td>
            <td><span class="status-cell ${getStatusClass(status)}">${status}</span></td>
        `;
        
        tbody.appendChild(row);
        
        // Add details row
        const detailsRow = document.createElement('tr');
        detailsRow.innerHTML = `
            <td colspan="7">
                <div class="resource-details" id="policy-details-${policy.name}">
                    <h4>Policy Results for ${policy.name}:</h4>
                    <table class="policy-details-table">
                        <thead>
                            <tr>
                                <th>Resource</th>
                                <th>Result</th>
                                <th>Rule</th>
                                <th>Message</th>
                                <th>Severity</th>
                                <th>Scored</th>
                                <th>Source</th>
                                <th>Timestamp</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${policy.results.map(result => `
                                <tr>
                                    <td>${result.resourceName}</td>
                                    <td class="result-icon ${result.result === 'pass' ? 'result-pass' : 'result-fail'}">
                                        ${result.result === 'pass' ? '✅' : '❌'}
                                    </td>
                                    <td>${result.rule}</td>
                                    <td class="message-cell">${result.message}</td>
                                    <td class="severity-cell">
                                        ${result.severity ? `<span class="severity-medium">${result.severity}</span>` : '-'}
                                    </td>
                                    <td>${result.scored}</td>
                                    <td>${result.source}</td>
                                    <td><a href="#" onclick="viewRawReport('${result.reportId}')" class="report-link timestamp">${formatTimestamp(result.timestamp)}</a></td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            </td>
        `;
        tbody.appendChild(detailsRow);
    });
}

// Utility functions
function updateTimestamp() {
    document.getElementById('lastUpdate').textContent = new Date().toLocaleTimeString();
}

function showLoading(isLoading) {
    const indicator = document.getElementById('loadingIndicator');
    if (isLoading) {
        indicator.classList.remove('hidden');
    } else {
        indicator.classList.add('hidden');
    }
}

function showError(message) {
    // Simple error display - could be enhanced with a toast/modal
    console.error(message);
    alert(`Error: ${message}`);
}

function refreshData() {
    loadDashboardData();
}

function getStatusClass(status) {
    switch(status) {
        case 'PASS':
        case 'READY':
            return 'status-pass';
        case 'FAIL':
        case 'NOT_READY':
            return 'status-fail';
        case 'MIXED':
        default:
            return 'status-mixed';
    }
}

function getComplianceColor(compliance) {
    if (compliance >= 90) return '#48bb78';
    if (compliance >= 70) return '#ed8936';
    return '#f56565';
}

function getCategoryClass(category) {
    if (category.includes('Pod Security Standards')) return 'category-pss';
    if (category.includes('Team')) return 'category-team';
    return '';
}

function formatTimestamp(timestamp) {
    return new Date(timestamp).toLocaleString();
}

// Navigation functions
function viewPolicy(policyName, scope) {
    const baseUrl = window.location.origin.replace(/^https:\/\/[^.]+/, 'https://console-openshift-console');
    let url;
    if (scope === 'Cluster') {
        url = `${baseUrl}/k8s/cluster/kyverno.io~v1~ClusterPolicy/${policyName}`;
    } else {
        url = `${baseUrl}/k8s/ns/${scope}/kyverno.io~v1~Policy/${policyName}`;
    }
    window.open(url, '_blank');
}

function viewRawReport(reportId) {
    const baseUrl = window.location.origin.replace(/^https:\/\/[^.]+/, 'https://console-openshift-console');
    const namespace = document.getElementById('currentNamespace').textContent;
    const url = `${baseUrl}/k8s/ns/${namespace}/wgpolicyk8s.io~v1alpha2~PolicyReport/${reportId}`;
    window.open(url, '_blank');
}

function toggleResourceDetails(resourceName) {
    const details = document.getElementById(`details-${resourceName}`);
    const icon = document.getElementById(`icon-${resourceName}`);
    
    if (details.classList.contains('expanded')) {
        details.classList.remove('expanded');
        icon.classList.remove('expanded');
        icon.textContent = '▶';
    } else {
        details.classList.add('expanded');
        icon.classList.add('expanded');
        icon.textContent = '▼';
    }
}

function togglePolicyDetails(policyName) {
    const details = document.getElementById(`policy-details-${policyName}`);
    const icon = document.getElementById(`policy-icon-${policyName}`);
    
    if (details.classList.contains('expanded')) {
        details.classList.remove('expanded');
        icon.classList.remove('expanded');
        icon.textContent = '▶';
    } else {
        details.classList.add('expanded');
        icon.classList.add('expanded');
        icon.textContent = '▼';
    }
}

function openConsole(section) {
    const baseUrl = window.location.origin.replace(/^https:\/\/[^.]+/, 'https://console-openshift-console');
    const namespace = document.getElementById('currentNamespace').textContent;
    const urls = {
        'clusterpolicies': `${baseUrl}/k8s/cluster/kyverno.io~v1~ClusterPolicy`,
        'namespacepolicies': `${baseUrl}/k8s/ns/${namespace}/kyverno.io~v1~Policy`,
        'reports': `${baseUrl}/k8s/ns/${namespace}/wgpolicyk8s.io~v1alpha2~PolicyReport`,
        'events': `${baseUrl}/k8s/ns/${namespace}/events`,
        'pods': `${baseUrl}/k8s/ns/${namespace}/pods`
    };
    window.open(urls[section], '_blank');
}
