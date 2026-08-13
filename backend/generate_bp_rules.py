import os
import csv

def generate_rules():
    # 10 Prefix variations
    prefixes = [
        "Architecture Review", "CoE Best Practice", "Security Blueprint", 
        "Production Hardening", "Quality Gate", "Critical Compliance", 
        "Consultant Recommendation", "Enterprise Standard", "Developer Guideline", 
        "Operational Standard"
    ]

    # Components list (approx 50)
    components = [
        "Object Store Store", "Object Store Remove", "Object Store Retrieve", "Choice Router",
        "HTTP Listener", "HTTP Request", "FTP: List", "Custom Policy", "Amazon S3: List Objects",
        "Transform Message (DWL)", "Email: Send", "Secure Properties Config", "Scatter-Gather",
        "Salesforce Update", "Salesforce Create", "Salesforce Query", "JMS Publish", "JMS Consume",
        "Database Update", "Database Select", "Database Bulk Insert", "Batch Job", "Batch Step",
        "File Read", "File Write", "Flow Reference", "OAuth2 Provider", "Kafka Producer", "Kafka Consumer",
        "Azure: Service Bus", "Anypoint MQ Subscriber", "Anypoint MQ Publisher", "Validation: Is Email",
        "Validation: Is IP", "Logger", "SFTP Write", "SFTP Read", "Global Error Handler", "APIKit Router",
        "Web Service Consumer", "VM Config", "VM Publish", "VM Listener", "LDAP Connector",
        "Redis: Set", "Redis: Get", "Parser Exception Listener", "Sockets: Connect", "REST Connect"
    ]

    # 10 Best Practice Deal-Breakers and their details
    # Each list item has: (id, name, category, severity, templates_list, remediation)
    bp_definitions = [
        (
            "BP-00001", "Credentials Externalization", "Security", "High",
            [
                "Enforce that sensitive connection credentials in {component} avoid hardcoded values.",
                "Ensure {component} passwords and client secrets are externalized via property placeholders.",
                "Verify {component} config uses dynamic key placeholders instead of hardcoded tokens.",
                "Audit {component} config attributes to check for hardcoded secrets or passphrases.",
                "Guarantee {component} connection properties do not write passwords in plain text."
            ],
            "Use property placeholders (e.g., ${secure::db.password}) instead of hardcoded values."
        ),
        (
            "BP-00002", "Secure Configuration Properties", "Security", "High",
            [
                "Verify if {component} utilizes secure-properties config to encrypt credentials.",
                "Check whether {component} properties are protected using Secure Properties Provider.",
                "Confirm that {component} encryption keys are defined in secure config properties.",
                "Ensure {component} config references secure properties when handling sensitive keys.",
                "Audit {component} setups to ensure integration with secure properties namespaces."
            ],
            "Configure a secure-properties element in XML to load and decrypt properties files."
        ),
        (
            "BP-00003", "Global Error Handling", "Error Handling", "Critical",
            [
                "Ensure {component} exceptions are routed to a global error handler configuration.",
                "Verify {component} error mapping strategy is defined in a global exception block.",
                "Check if {component} error handler propagates faults consistently across applications.",
                "Enforce that {component} error blocks define fallback strategies to avoid silent failures.",
                "Confirm that {component} failures invoke the application default error handler."
            ],
            "Define a global error-handler and configure defaultErrorHandler-ref under the configuration tag."
        ),
        (
            "BP-00004", "SQL/SOQL Injection Prevention", "Security", "Critical",
            [
                "Avoid using string concatenation (++) in {component} for query parameters.",
                "Ensure DataWeave transformations for {component} utilize bound variables for SQL query builders.",
                "Check if {component} DB statement query formatting prevents SQL/SOQL injection risks.",
                "Enforce parameterized SQL schemas for {component} instead of dynamic string building.",
                "Verify that {component} filters sanitize inputs and avoid inline string appending."
            ],
            "Use parameterized queries (e.g. :param) or DataWeave bound variables instead of ++ string concatenation."
        ),
        (
            "BP-00005", "PII Log Masking", "Security", "Medium",
            [
                "Configure log masking in log4j2.xml for {component} trace statements.",
                "Ensure {component} loggers avoid printing sensitive plain-text payloads or tokens.",
                "Check if {component} logging patterns filter out PII or authorization headers.",
                "Verify {component} logger elements mask credentials before printing output logs.",
                "Enforce log replacement layouts when loggers output data from {component} flows."
            ],
            "Configure PatternLayout replacements in log4j2.xml or use custom masking classes."
        ),
        (
            "BP-00006", "Outbound Connection Reconnection", "Reliability", "Medium",
            [
                "Configure explicit reconnection strategies (reconnect or reconnect-forever) on {component}.",
                "Ensure {component} outbound connections define reconnection policies for network drops.",
                "Verify {component} uses reconnect element to handle transient timeouts cleanly.",
                "Check if {component} client connections declare retry attempts and frequency intervals.",
                "Audit {component} connector config to verify explicit retry policies on startup fail."
            ],
            "Add a <reconnection> block with <reconnect> or <reconnect-forever> inside the connector configuration."
        ),
        (
            "BP-00007", "APIKit Router Compliance", "Best Practices", "Medium",
            [
                "Enforce request validation via APIKit Router when routing to {component}.",
                "Ensure inbound listener flows for {component} pass through the APIKit schema validator.",
                "Check if {component} API routing relies on APIKit configurations for RAML compliance.",
                "Verify that APIKit configuration is linked to the {component} flow listener endpoint.",
                "Audit if {component} API interface uses APIKit config for routing and payload validation."
            ],
            "Use APIKit Router to route HTTP Listener traffic to correct endpoints and validate payloads against specs."
        ),
        (
            "BP-00008", "API Autodiscovery Integration", "Governance", "Critical",
            [
                "Enforce API Manager gateway policy control by configuring autodiscovery on {component}.",
                "Ensure {component} is linked to API Gateway autodiscovery configurations using dynamic API IDs.",
                "Verify {component} defines api-gateway:autodiscovery blocks to automatically pull policies.",
                "Audit {component} flow setups to guarantee active API Autodiscovery coupling.",
                "Confirm that {component} deployment integrates with API Manager gateway autodiscovery elements."
            ],
            "Add an <api-gateway:autodiscovery> element in XML, referencing the main flow name and linking it to the API Manager API ID."
        ),
        (
            "BP-00009", "HTTPS/TLS Context Enforcement", "Security", "High",
            [
                "Enforce encrypted communication protocols by configuring a TLS Context on {component}.",
                "Ensure {component} listener or requester config utilizes secure HTTPS protocols with tls:context.",
                "Verify if {component} references a configured truststore or keystore TLS setting.",
                "Audit {component} HTTP configs to ensure TLS secure context wrapping is explicitly defined.",
                "Confirm that outbound connections on {component} validate SSL certificates using truststores."
            ],
            "Configure a <tls:context> block referencing valid keystore/truststore settings inside HTTP Listener or Request configurations."
        ),
        (
            "BP-00010", "Input Validation Enforcement", "Robustness", "High",
            [
                "Enforce input data schema constraints by configuring validator filters on {component}.",
                "Ensure {component} payload validation is active using explicit validation module assertions.",
                "Verify that {component} validates inbound properties (like query params or payloads) on entry.",
                "Audit if {component} includes validation checks to prevent corrupt data propagation downstream.",
                "Guarantee that {component} flows raise validation errors when processing malformed input structures."
            ],
            "Use validation module elements (e.g. <validation:is-not-blank>, <validation:is-true>) to validate request payloads, headers, and query parameters."
        ),
        (
            "BP-00011", "MUnit Test Suite Coverage", "Robustness", "High",
            [
                "Ensure MUnit test suites are configured for verifying flow logic, response headers, and exception mapping.",
                "Verify that {component} flows have associated MUnit tests checking standard assertions.",
                "Check if {component} flow behaviors are validated under a designated MUnit test suite.",
                "Audit the presence of MUnit tests to cover all execution branches of {component}.",
                "Ensure that {component} error handling is covered by fault injection tests in MUnit."
            ],
            "Create MUnit test suites under src/test/munit/ directory to achieve comprehensive flow coverage."
        ),
        (
            "BP-00012", "Environment Properties Segregation", "Best Practices", "Medium",
            [
                "Separate environment-specific configuration properties (dev, test, prod) from standard global properties to support CI/CD pipelines.",
                "Verify that environment configurations for {component} are segregated into distinct properties files.",
                "Check if property definitions for {component} use environment-specific YAML or properties files.",
                "Enforce segregation of environment keys to avoid deploying dev credentials into production setups for {component}.",
                "Guarantee that {component} environments reference dynamic property settings."
            ],
            "Separate property configurations into distinct environment-specific files (e.g., dev-properties.yaml, prod-properties.yaml) loaded dynamically."
        ),
        (
            "BP-00013", "DataWeave Version and Header Standards", "Quality Gate", "Medium",
            [
                "Verify that DataWeave scripts declare explicit version headers (%dw 2.0) and output formats (application/json, application/java).",
                "Ensure {component} DataWeave scripts declare explicit %dw 2.0 version headers.",
                "Check if DataWeave transformations in {component} declare output MIME formats.",
                "Audit DataWeave expressions in {component} to guarantee explicit version headers.",
                "Verify output directives are explicitly set in DataWeave bodies for {component} flows."
            ],
            "Prepend DataWeave scripts with '%dw 2.0' and an output directive (e.g., 'output application/json')."
        ),
        (
            "BP-00014", "Choice Router Fallback Configuration", "Robustness", "Medium",
            [
                "Ensure all Choice Router components declare an <otherwise> fallback block to handle unmatched routing conditions cleanly.",
                "Verify that choice routers in {component} flows define a fallback otherwise branch.",
                "Audit choice routing blocks on {component} to check for otherwise components.",
                "Confirm that Choice Router paths for {component} include a fallback path to prevent unhandled routing exceptions.",
                "Enforce choice otherwise tags for fallback handling when routing {component} requests."
            ],
            "Configure an <otherwise> block inside Choice Routers to handle all default or unmatched conditions."
        ),
        (
            "BP-00015", "Logger Category Standards", "Operational Standard", "Low",
            [
                "Enforce explicit category definitions on all Logger elements to allow targeted log level configuration and prevent console log spam.",
                "Verify that logger calls for {component} specify a custom logging category.",
                "Check if logging messages in {component} define explicit categories.",
                "Enforce specific category settings on loggers for {component} to allow granular log filtering.",
                "Ensure {component} logger categories are explicitly declared and follow package naming conventions."
            ],
            "Define a specific 'category' attribute (e.g., category='com.mycompany.api') on all Logger elements."
        )
    ]


    out_csv = "app/data/mule_best_practices.csv"
    os.makedirs(os.path.dirname(out_csv), exist_ok=True)

    rules = []
    rule_idx = 1
    
    # We want at least 10,000 rules.
    # We loop through prefixes, components, best practices, and templates.
    # Total combinations: 10 (prefixes) * 49 (components) * 10 (bp_definitions) * 5 (templates) = 24,500 combinations!
    # That is more than enough. Let's limit or generate precisely up to ~10,100 rules to keep file size reasonable.
    
    target_count = 10100
    
    for prefix in prefixes:
        for component in components:
            for bp_id, bp_name, category, severity, templates, remediation in bp_definitions:
                for temp in templates:
                    if len(rules) >= target_count:
                        break
                        
                    rule_text = f"{prefix}: {temp.format(component=component)}"
                    rule_id = f"BP-RULE-{rule_idx:05d}"
                    
                    rules.append({
                        "rule_id": rule_id,
                        "rule_text": rule_text,
                        "severity": severity,
                        "category": category,
                        "component": component,
                        "remediation": remediation
                    })
                    rule_idx += 1
                if len(rules) >= target_count:
                    break
            if len(rules) >= target_count:
                break
        if len(rules) >= target_count:
            break

    # Write to CSV
    with open(out_csv, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=["rule_id", "rule_text", "severity", "category", "component", "remediation"])
        writer.writeheader()
        writer.writerows(rules)

    print(f"Generated {len(rules)} best practice rules in {out_csv}.")

if __name__ == "__main__":
    generate_rules()
