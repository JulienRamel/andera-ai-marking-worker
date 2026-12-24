#!/bin/sh
# Creates our own authority and the C2PA signing certificate it issues, in certs/.
# Free, but C2PA tools show the signature as "untrusted": use a certificate of the C2PA trust list to be recognized.
set -eu
cd "$(dirname "$0")/.."
NAME="${1:?Usage: scripts/create-certificate.sh \"My App\"}"
[ ! -e certs/sign.key ] || { echo "certs/sign.key already exists: images signed with it would no longer be recognized" >&2; exit 1; }
umask 077
mkdir -p certs
cd certs
trap 'rm -f sign.csr leaf.pem extensions.cnf ca.srl' EXIT
openssl ecparam -name prime256v1 -genkey -noout -out ca.key
openssl req -x509 -new -key ca.key -sha256 -days 3650 -subj "/O=$NAME/CN=$NAME Root" \
  -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" -out ca.pem
openssl ecparam -name prime256v1 -genkey -noout | openssl pkcs8 -topk8 -nocrypt -out sign.key
openssl req -new -key sign.key -subj "/O=$NAME/CN=$NAME" -out sign.csr
printf 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=emailProtection\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid\n' > extensions.cnf
openssl x509 -req -in sign.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 825 -sha256 -extfile extensions.cnf -out leaf.pem
cat leaf.pem ca.pem > sign.pem
echo "Back up certs/: without it, older signatures are no longer recognized."
echo "Move certs/ca.key off this server: it is only needed to issue the next certificate."
