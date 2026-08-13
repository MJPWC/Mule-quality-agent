import os
import sys

# Add backend dir to python path
backend_dir = os.path.dirname(os.path.abspath(__file__))
sys.path.append(backend_dir)

from app.services.rules import RuleEngine
from app.services.rag_engine import RAGEngine

def test_static_rules():
    print("Running static rules verification...")
    
    # 1. Test log4j2.xml exclusion
    log4j2_content = """<?xml version="1.0" encoding="utf-8"?>
<Configuration>
    <Appenders>
        <Routing name="Router">
            <Routes pattern="${sys:thf.logger.destination:-Console}">
                <Route ref="File" key="File" />
            </Routes>
        </Routing>
    </Appenders>
</Configuration>
"""
    # Write temporary file
    temp_log4j_path = os.path.join(backend_dir, "log4j2.xml")
    with open(temp_log4j_path, "w", encoding="utf-8") as f:
        f.write(log4j2_content)
        
    engine = RuleEngine(base_path=backend_dir)
    files_map = {"mule_xml": ["log4j2.xml"], "dwl": []}
    
    issues = engine.analyze(files_map)
    
    # Cleanup temp file
    if os.path.exists(temp_log4j_path):
        os.remove(temp_log4j_path)
        
    print(f"Issues found in log4j2.xml: {len(issues)}")
    assert len(issues) == 0, f"Expected 0 issues in log4j2.xml, found: {issues}"
    print("[OK] Successfully skipped log4j2.xml / did not flag routing key!")

    # 2. Test key attribute in Mule XML with secure tag (should flag)
    secure_xml_content = """<?xml version="1.0" encoding="UTF-8"?>
<mule xmlns:secure-properties="http://www.mulesoft.org/schema/mule/secure-properties"
      xmlns="http://www.mulesoft.org/schema/mule/core"
      xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
      xsi:schemaLocation="http://www.mulesoft.org/schema/mule/core http://www.mulesoft.org/schema/mule/core/current/mule.xsd">
    <secure-properties:config name="Secure_Properties_Config" file="secure.properties" key="my-super-secret-key" encryptionAlgorithm="AES"/>
</mule>
"""
    temp_secure_path = os.path.join(backend_dir, "secure_config.xml")
    with open(temp_secure_path, "w", encoding="utf-8") as f:
        f.write(secure_xml_content)
        
    engine = RuleEngine(base_path=backend_dir)
    files_map = {"mule_xml": ["secure_config.xml"], "dwl": []}
    issues = engine.analyze(files_map)
    
    # Cleanup
    if os.path.exists(temp_secure_path):
        os.remove(temp_secure_path)
        
    print(f"Issues found in secure_config.xml: {len(issues)}")
    assert len(issues) == 1, f"Expected 1 issue in secure_config.xml, found: {issues}"
    assert "key" in issues[0].description, f"Expected issue to be about 'key' attribute: {issues[0].description}"
    print("[OK] Successfully flagged hardcoded key attribute in secure properties configuration!")

    # 3. Test non-sensitive key attribute in standard Mule component (like objectstore:store key="session_id") - should not flag
    store_xml_content = """<?xml version="1.0" encoding="UTF-8"?>
<mule xmlns:os="http://www.mulesoft.org/schema/mule/os"
      xmlns="http://www.mulesoft.org/schema/mule/core"
      xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
      xsi:schemaLocation="http://www.mulesoft.org/schema/mule/core http://www.mulesoft.org/schema/mule/core/current/mule.xsd">
    <os:store key="session_id" value="#[payload]" objectStore="myObjectStore"/>
</mule>
"""
    temp_store_path = os.path.join(backend_dir, "store_config.xml")
    with open(temp_store_path, "w", encoding="utf-8") as f:
        f.write(store_xml_content)
        
    engine = RuleEngine(base_path=backend_dir)
    files_map = {"mule_xml": ["store_config.xml"], "dwl": []}
    issues = engine.analyze(files_map)
    
    # Cleanup
    if os.path.exists(temp_store_path):
        os.remove(temp_store_path)
        
    print(f"Issues found in store_config.xml: {len(issues)}")
    assert len(issues) == 0, f"Expected 0 issues in store_config.xml, found: {issues}"
    print("[OK] Successfully skipped hardcoded key in non-security component (os:store)!")

    # 4. Test normal password attribute in Mule XML (should flag)
    db_xml_content = """<?xml version="1.0" encoding="UTF-8"?>
<mule xmlns:db="http://www.mulesoft.org/schema/mule/db"
      xmlns="http://www.mulesoft.org/schema/mule/core"
      xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
      xsi:schemaLocation="http://www.mulesoft.org/schema/mule/core http://www.mulesoft.org/schema/mule/core/current/mule.xsd">
    <db:config name="Database_Config">
        <db:my-connection password="plain_text_password" />
    </db:config>
</mule>
"""
    temp_db_path = os.path.join(backend_dir, "db_config.xml")
    with open(temp_db_path, "w", encoding="utf-8") as f:
        f.write(db_xml_content)
        
    engine = RuleEngine(base_path=backend_dir)
    files_map = {"mule_xml": ["db_config.xml"], "dwl": []}
    issues = engine.analyze(files_map)
    
    # Cleanup
    if os.path.exists(temp_db_path):
        os.remove(temp_db_path)
        
    print(f"Issues found in db_config.xml: {len(issues)}")
    assert len(issues) == 1, f"Expected 1 issue in db_config.xml, found: {issues}"
    assert "password" in issues[0].description, f"Expected issue to be about 'password' attribute: {issues[0].description}"
    print("[OK] Successfully flagged hardcoded password attribute in database configuration!")


def test_rag_rules():
    print("Running RAG rules verification...")
    csv_path = os.path.join(backend_dir, "app", "data", "mule_rules_master.csv")
    index_path = os.path.join(backend_dir, "app", "data", "vector_index.faiss")
    
    rag = RAGEngine(csv_path=csv_path, index_path=index_path)
    rag.initialize()
    
    # Check that search for "Potential hardcoded secret in attribute 'key'"
    # does not return the exact false positive rule or very high similarity (> 0.9) matching rules.
    query = "Potential hardcoded secret in attribute 'key'"
    results = rag.search(query, top_k=5)
    
    print("RAG search results for query:")
    bad_matches = []
    for r in results:
        print(f"  - [{r['rule_id']}] (Sim: {r['similarity']:.3f}) {r['rule_text']}")
        if "Autonomous Learning: Potential hardcoded secret in attribute 'key'" in r['rule_text'] or "Potential hardcoded secret in attribute 'key'" in r['rule_text']:
            # Check if similarity is high, representing a match of this rule
            if r['similarity'] >= 0.8:
                bad_matches.append(r)
                
    assert len(bad_matches) == 0, f"Expected 0 false positive learned rule matches, found: {bad_matches}"
    print("[OK] Successfully verified that cleaned vector index does not return the false positive learned rule!")


def main():
    test_static_rules()
    test_rag_rules()
    print("\n[SUCCESS] ALL TESTS PASSED SUCCESSFULLY!")

if __name__ == "__main__":
    main()
