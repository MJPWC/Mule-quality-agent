import os
from jinja2 import Template

class ReportGenerator:
    def __init__(self, reports_path: str):
        self.reports_path = reports_path

    def generate_markdown(self, scan_id: str, data: dict) -> str:
        template_str = """
# MuleSoft Analysis Report: {{ data.project_name }}

## Overview
- **Grade**: {{ data.grade }}
- **Scan ID**: {{ data.scan_id }}
- **Created At**: {{ data.created_at }}

{% if data.executive_summary %}
## Executive Summary
{{ data.executive_summary }}
{% endif %}

## Metrics
| Metric | Score |
| --- | --- |
| Reliability | {{ data.metrics.reliability }} |
| Security | {{ data.metrics.security }} |
| Maintainability | {{ data.metrics.maintainability }} |
| Complexity | {{ data.metrics.complexity }} |

## Issues Summary
- **High**: {{ data.issues_count.high }}
- **Medium**: {{ data.issues_count.medium }}
- **Low**: {{ data.issues_count.low }}

## Detailed Issues
{% for issue in data.issues if not issue.get('ignored', False) %}
### {{ issue.type }}: {{ issue.severity }}
- **Description**: {{ issue.description }}
- **File**: {{ issue.file_path }}
- **Fix Suggestion**: {{ issue.fix_suggestion }}

---
{% endfor %}

## Recommendations
1. Ensure all secrets are externalized.
2. Review DataWeave transformations for security risks.
3. Implement a global exception strategy.
"""
        template = Template(template_str)
        rendered = template.render(data=data)
        
        md_path = os.path.join(self.reports_path, f"{scan_id}.md")
        with open(md_path, "w", encoding="utf-8") as f:
            f.write(rendered)
            
        return md_path
