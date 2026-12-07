"""Ubuntu-only fictional DB/file recovery drill; never writes production records.

Uses the existing postgres:16 image with network=none and isolated bind mounts.
Production access is limited to exporting its schema and observing HTTP status.
Evidence never represents the harness audit row as application audit-chain proof.
"""
import datetime
import hashlib
import json
import os
import pathlib
import subprocess
import tarfile
import time
import uuid


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def main():
    if os.name != 'posix' or os.getuid() != 1000:
        raise RuntimeError('Run only as the authorized Ubuntu project owner')
    base = pathlib.Path('/home/yingai/apps/cse03')
    parent = pathlib.Path('/home/yingai/backups/tcm-production')
    for p in [base, parent, *parent.parents]:
        if p.is_symlink():
            raise RuntimeError('Symlink destination refused')
    os.umask(0o077)
    run_id = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ') + '-file-recovery-drill'
    root = parent / run_id
    root.mkdir(mode=0o700)
    cases = []
    containers = []

    def call(args, data=None, check=True):
        p = subprocess.run(args, input=data, capture_output=True, timeout=120)
        if check and p.returncode:
            raise RuntimeError('Drill command failed; raw output withheld')
        return p

    def record(name, operation):
        operation()
        cases.append({'id': name, 'status': 'passed', 'testedAt': now()})

    def docker(name, *args, data=None):
        if name not in containers:
            raise RuntimeError('Non-drill mutation refused')
        return call(['docker', 'exec', '-i', name, *args], data)

    def sql(name, query):
        return docker(name, 'psql', '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-U',
                      'fictional_owner', '-d', 'fictional', data=query.encode()).stdout

    def database(suffix):
        name = 'tcm-file-drill-' + uuid.uuid4().hex[:12] + '-' + suffix
        data = root / (suffix + '-database')
        data.mkdir(mode=0o700)
        call(['docker', 'run', '-d', '--name', name, '--network', 'none',
              '--restart', 'no', '--label', 'tcm.scope=fictional-file-recovery',
              '-e', 'POSTGRES_USER=fictional_owner', '-e', 'POSTGRES_DB=fictional',
              '-e', 'POSTGRES_HOST_AUTH_METHOD=trust',
              '--mount', 'type=bind,src=' + str(data) + ',dst=/var/lib/postgresql/data',
              'postgres:16'])
        containers.append(name)
        for _ in range(40):
            if call(['docker', 'exec', name, 'pg_isready', '-U', 'fictional_owner'], check=False).returncode == 0:
                return name
            time.sleep(0.5)
        raise RuntimeError('Isolated database did not become ready')

    try:
        source = database('source')
        target = database('restored')
        schema = call(['docker', 'exec', 'cse03-db-1', 'sh', '-c',
                       'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --schema-only --no-owner --no-privileges']).stdout
        (root / 'schema.sql').write_bytes(schema)
        docker(source, 'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-U',
               'fictional_owner', '-d', 'fictional', data=schema)
        patient, document, audit = [str(uuid.uuid4()) for _ in range(3)]
        # Prisma's PostgreSQL timestamps have millisecond precision.
        created = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='milliseconds')
        storage_key = 'documents/' + document + '.txt'
        files = root / 'source-files'
        file = files / storage_key
        file.parent.mkdir(parents=True, mode=0o700)
        payload = b'FICTIONAL RECOVERY DRILL ONLY. No real person or clinical information.\n'
        file.write_bytes(payload)
        file.chmod(0o600)
        baseline = {'id': document, 'patientId': patient, 'storageKey': storage_key,
                    'createdAt': created, 'fileSha256': digest(payload),
                    'mtimeNs': file.stat().st_mtime_ns, 'mode': 0o600}
        sql(source, f'''BEGIN;
INSERT INTO "Patient" (id,"patientId","firstName","lastName","createdAt","updatedAt")
VALUES ('{patient}','FICTIONAL-{patient}','Fictional','Recovery Test','{created}','{created}');
INSERT INTO "Document" (id,"patientId",name,"documentType","storageKey","createdAt")
VALUES ('{document}','{patient}','Fictional recovery file','test','{storage_key}','{created}');
INSERT INTO "AuditLog" (id,"serviceId","patientId",action,resource,"resourceId",source,module,summary,"createdAt")
VALUES ('{audit}','isolated-recovery-harness','{patient}','fictional_fixture','document','{document}',
'Isolated SQL test harness','recovery_test','Fictional fixture association; not application audit-chain evidence','{created}');
COMMIT;''')

        def inspect(name, folder, expected=baseline):
            raw = sql(name, f'''BEGIN READ ONLY;
SELECT row_to_json(x) FROM (SELECT d.id,d."patientId",d."storageKey",
to_char(d."createdAt",'YYYY-MM-DD"T"HH24:MI:SS.US') AS created,
p.id AS related_patient,a.id AS audit_id FROM "Document" d
JOIN "Patient" p ON p.id=d."patientId"
JOIN "AuditLog" a ON a."resourceId"=d.id AND a."patientId"=p.id
WHERE d.id='{document}') x; COMMIT;''')
            item = json.loads(raw.decode().strip())
            assert item['id'] == expected['id'] and item['patientId'] == patient
            assert item['related_patient'] == patient and item['audit_id'] == audit
            assert item['storageKey'] == expected['storageKey']
            assert datetime.datetime.fromisoformat(item['created']) == datetime.datetime.fromisoformat(created).replace(tzinfo=None), 'Fictional record timestamp changed'
            f = folder / item['storageKey']
            assert f.resolve().is_relative_to(folder.resolve())
            assert f.stat().st_mode & 0o777 == expected['mode']
            assert digest(f.read_bytes()) == expected['fileSha256']
            assert f.stat().st_mtime_ns == expected['mtimeNs']

        record('fictional-record-file-and-harness-audit-association', lambda: inspect(source, files))
        call(['docker', 'restart', source])
        for _ in range(40):
            if call(['docker', 'exec', source, 'pg_isready', '-U', 'fictional_owner'], check=False).returncode == 0:
                break
            time.sleep(0.5)
        record('isolated-database-restart-preserves-record-and-file', lambda: inspect(source, files))
        backup = root / 'matching-backup'
        backup.mkdir(mode=0o700)
        dump = docker(source, 'pg_dump', '-U', 'fictional_owner', '-d', 'fictional', '-Fc').stdout
        (backup / 'database.dump').write_bytes(dump)
        (backup / 'fixture.json').write_text(json.dumps(baseline, indent=2) + '\n')
        with tarfile.open(backup / 'files.tar', 'w', format=tarfile.PAX_FORMAT) as t:
            t.add(files, arcname='files')
        manifest = {name: digest((backup / name).read_bytes())
                    for name in ['database.dump', 'files.tar', 'fixture.json']}
        (backup / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')

        def validate(bundle):
            for name, checksum in manifest.items():
                assert digest((bundle / name).read_bytes()) == checksum

        record('current-matching-database-and-file-backup', lambda: validate(backup))

        def rejected(name, operation):
            try:
                operation()
            except (AssertionError, FileNotFoundError, PermissionError, json.JSONDecodeError):
                cases.append({'id': name, 'status': 'passed', 'testedAt': now(),
                              'detail': 'Expected fault detected; no production change.'})
            else:
                raise AssertionError('Fault was not detected: ' + name)

        rejected('missing-backup-rejected', lambda: validate(root / 'absent-backup'))
        damaged = root / 'damaged-backup'
        damaged.mkdir(mode=0o700)
        (damaged / 'database.dump').write_bytes(dump[:len(dump) // 2])
        rejected('damaged-backup-rejected', lambda: validate(damaged))
        file.chmod(0)
        rejected('wrong-permission-rejected', lambda: file.read_bytes())
        file.chmod(0o600)
        record('wrong-permission-repaired-in-isolation', lambda: inspect(source, files))
        moved = file.with_suffix('.held')
        file.rename(moved)
        rejected('missing-file-rejected', lambda: inspect(source, files))
        moved.rename(file)
        record('missing-file-repaired-in-isolation', lambda: inspect(source, files))
        sql(source, f'''UPDATE "Document" SET "storageKey"='documents/incorrect.txt' WHERE id='{document}';''')
        rejected('database-file-mismatch-rejected', lambda: inspect(source, files))
        sql(source, f'''UPDATE "Document" SET "storageKey"='{storage_key}' WHERE id='{document}';''')
        record('database-reference-repaired-in-isolation', lambda: inspect(source, files))
        sql(source, f'''DELETE FROM "Document" WHERE id='{document}';''')
        file.unlink()
        docker(target, 'pg_restore', '--exit-on-error', '--no-owner', '--no-privileges',
               '-U', 'fictional_owner', '-d', 'fictional', data=dump)
        restored = root / 'restored-files'
        restored.mkdir(mode=0o700)
        with tarfile.open(backup / 'files.tar') as t:
            t.extractall(restored, filter='data')
        restored_metadata = json.loads((backup / 'fixture.json').read_text())
        restored_file = restored / 'files' / restored_metadata['storageKey']
        os.utime(restored_file, ns=(restored_metadata['mtimeNs'], restored_metadata['mtimeNs']))
        record('restore-matching-record-file-identifiers-relations-times-permissions',
               lambda: inspect(target, restored / 'files'))
        record('original-backup-remains-valid-after-fault-tests', lambda: validate(backup))
        observations = call(['curl', '-sS', '--max-time', '8', '-o', '/dev/null', '-w',
                             '%{http_code}', '-H', 'Host: cse03.tcmusa.ai', 'http://127.0.0.1/'], check=False)
        report = {'version': 1, 'runId': run_id, 'finishedAt': now(), 'scope':
                  'Actual isolated PostgreSQL and filesystem drill; SQL harness, not application workflow',
                  'sourceRevision': call(['git', '-C', str(base / 'src'), 'rev-parse', 'HEAD']).stdout.decode().strip(),
                  'cases': cases, 'isolatedChecksPassed': True, 'overallStatus': 'incomplete',
                  'fixture': baseline | {'auditId': audit}, 'auditScope':
                  'Harness-created AuditLog relationship checked; application audit chain and authorization not tested',
                  'productionHttpStatus': observations.stdout.decode(),
                  'productionWritePerformed': False, 'productionRestartPerformed': False,
                  'normalDeploymentPerformed': False, 'visibleApplicationAccessVerified': False,
                  'offHostRestoreVerified': False, 'privateEvidenceLocation': str(root),
                  'remainingRequirements': ['Working authorized application session and real protected file read/write implementation',
                                            'Validated non-root application identity and permanent storage mount',
                                            'Approved off-host recovery prerequisite before production cutover',
                                            'Actual application restart, normal deployment, visible access and audit-chain verification'],
                  'retention': 'Manual hold; no automatic cleanup of evidence or backup',
                  'testContainers': containers, 'testNetwork': 'none', 'hostPortsPublished': False}
        (root / 'report.json').write_text(json.dumps(report, indent=2) + '\n')
        (root / 'fixture.json').write_text(json.dumps(baseline, indent=2) + '\n')
        print(json.dumps(report, indent=2))
    finally:
        for name in containers:
            call(['docker', 'stop', name], check=False)


if __name__ == '__main__':
    main()
