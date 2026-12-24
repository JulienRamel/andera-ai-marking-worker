#!/bin/sh
# Creates the C2PA signing certificate, in certs/, issued by our own authority: created the first time, reused after that.
# Free, but C2PA tools show the signature as "untrusted": use a certificate of the C2PA trust list to be recognized.
# To renew it, bring back certs/ca.key and certs/ca.pem and use the same name: older signatures stay recognized.
set -eu
cd "$(dirname "$0")/.."
NAME="${1:?Usage: scripts/create-certificate.sh \"My App\"}"
umask 077
mkdir -p certs
cd certs
if [ -e ca.key ] && [ -e ca.pem ]; then
  echo "Reusing the authority in certs/"
elif [ -e ca.key ] || [ -e ca.pem ] || [ -e sign.pem ]; then
  echo "certs/ca.key and certs/ca.pem are both needed to renew a certificate: with a new authority, older signatures would no longer be recognized" >&2
  exit 1
else
  openssl ecparam -name prime256v1 -genkey -noout -out ca.key
  openssl req -x509 -new -key ca.key -sha256 -days 7300 -subj "/O=$NAME/CN=$NAME Root" \
    -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" -out ca.pem
fi
trap 'rm -f new.key sign.csr leaf.pem extensions.cnf ca.srl' EXIT
openssl ecparam -name prime256v1 -genkey -noout | openssl pkcs8 -topk8 -nocrypt -out new.key
openssl req -new -key new.key -subj "/O=$NAME/CN=$NAME" -out sign.csr
printf 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=emailProtection\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid\n' > extensions.cnf
openssl x509 -req -in sign.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 3650 -sha256 -extfile extensions.cnf -out leaf.pem
cat leaf.pem ca.pem > sign.pem
mv new.key sign.key
echo "Back up certs/: without it, older signatures are no longer recognized."
echo "Keep certs/ca.key off the server: it is only needed to renew the certificate."
