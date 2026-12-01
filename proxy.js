//v20250804 Updated PGA domains

function ip2int(ip)
{
    var iv = ip.split('.');
    var rv = (iv[0] &0xff) << 24 | (iv[1] &0xff) << 16 | (iv[2] &0xff) <<8 | (iv[3] &0xff);

    return rv;
}

function xisInNet(ip, net, mask)
{
    var ip = ip2int(ip);
    var net = ip2int(net);
    var mask = ip2int(mask);

    if ((ip & mask) == (net & mask)) return 1;
    return 0;
}

function FindProxyForURL(url, host)
{
   me = myIpAddress();

   if(dnsDomainIs(host,".ford.com") ||
      dnsDomainIs(host,".webex.com") ||
      dnsDomainIs(host,".fordcredit.com") ||
      dnsDomainIs(host,".fordpro.com") ||
      dnsDomainIs(host,".mazda.co.jp") ||
      dnsDomainIs(host,".gcp.cloud.es.io") ||
      dnsDomainIs(host,".gcp.glb.confluent.cloud") ||
      dnsDomainIs(host,".gke.goog") ||
      dnsDomainIs(host,".kernels.googleusercontent.com") ||
      dnsDomainIs(host,".bluel3.com") ||
      dnsDomainIs(host,".bluel3.tools") ||
      dnsDomainIs(host,".neo4j.io") ||
      dnsDomainIs(host,".dealerconnection.com.cn") ||
      dnsDomainIs(host,".dealerconnection.com") ||
      dnsDomainIs(host,".fiservapps.com") ||
      dnsDomainIs(host,".fiservapps.solutions") ||
      dnsDomainIs(host,".onefiserv.net") ||
      dnsDomainIs(host,".2170.murex-saas.com"))
   {
       if(isResolvable(host)) 
         return "DIRECT";
   };

   if ( isPlainHostName(host) ||
        dnsDomainIs(host,".local") ||
        shExpMatch(host,"19.*") ||
        shExpMatch(host,"10.*") ||
	shExpMatch(host,"192.168.*") ||
        shExpMatch(host,"127.0.0.1"))
   return "DIRECT";

   if ( dnsDomainIs(host,".office.com") ||
        dnsDomainIs(host,".office365.com") ||
        dnsDomainIs(host,".outlook.com") ||
        dnsDomainIs(host,".sharepoint.com") ||
        dnsDomainIs(host,".skypeforbusiness.com"))
   {
       x = me.substring(me.lastIndexOf('.')+1) % 2;

       if (x == 1) return "PROXY 19.12.80.230:84; PROXY 19.12.64.230:84";
                   return "PROXY 19.12.64.230:84; PROXY 19.12.80.230:84";
   };

   if ( dnsDomainIs(host,".openai.com"))
   {
       x = me.substring(me.lastIndexOf('.')+1) % 2;

       if (x == 1) return "PROXY 19.12.80.237:83; PROXY 19.12.64.237:83"; //Ashburn, Chicago
                   return "PROXY 19.12.64.237:83; PROXY 19.12.80.237:83"; //Chicago, Ashburn
   };

   if (xisInNet(me,"19.235.192.0","255.255.192.0") || 
       xisInNet(me,"19.200.0.0","255.254.0.0"))
   {
        return "PROXY 19.12.16.64:83"; //Dubai & South Africa to Frankfurt
   };
   
   if (xisInNet(me,"19.195.128.0","255.255.240.0") ||
       xisInNet(me,"19.199.0.0","255.255.0.0") ||
       xisInNet(me,"19.202.64.0","255.255.192.0") ||
       xisInNet(me,"19.225.0.0","255.255.0.0") ||
       xisInNet(me,"19.226.0.0","255.255.0.0") ||
       xisInNet(me,"19.233.0.0","255.255.0.0") ||
       xisInNet(me,"19.236.0.0","255.252.0.0") ||
       xisInNet(me,"19.249.176.0","255.255.240.0") ||
       xisInNet(me,"19.249.192.0","255.255.224.0"))
   {
        return "PROXY 19.12.48.64:83"; //India
   };
   
   if (xisInNet(me,"19.193.0.0","255.255.0.0") ||
       xisInNet(me,"19.195.0.0","255.255.0.0") ||
       xisInNet(me,"19.197.0.0","255.255.0.0") ||
       xisInNet(me,"19.200.0.0","255.248.0.0") ||
       xisInNet(me,"19.208.0.0","255.252.0.0") ||
       xisInNet(me,"19.215.0.0","255.255.0.0") ||
       xisInNet(me,"19.223.0.0","255.255.0.0") ||
       xisInNet(me,"19.224.0.0","255.240.0.0") ||
       xisInNet(me,"19.240.0.0","255.252.0.0") ||
       xisInNet(me,"19.244.0.0","255.254.0.0") ||
       xisInNet(me,"19.249.0.0","255.255.0.0") ||
       xisInNet(me,"19.250.0.0","255.254.0.0") ||
       xisInNet(me,"19.252.0.0","255.255.0.0"))
   {
        return "PROXY 19.12.32.11:83"; //Singapore
   };

   if (xisInNet(me,"19.144.0.0","255.240.0.0") ||
       xisInNet(me,"19.160.0.0","255.224.0.0") ||
       xisInNet(me,"19.194.0.0","255.255.0.0") ||
       xisInNet(me,"19.198.0.0","255.255.0.0") ||
       xisInNet(me,"19.216.0.0","255.254.0.0") ||
       xisInNet(me,"19.218.0.0","255.255.0.0") ||
       xisInNet(me,"19.248.0.0","255.255.0.0") ||
       xisInNet(me,"19.252.0.0","255.252.0.0"))
   {
        return "PROXY 19.12.16.64:83"; //Frankfurt
   };

   if (xisInNet(me,"19.32.128.0","255.255.224.0") || 
       xisInNet(me,"19.32.160.0","255.255.240.0") || 
       xisInNet(me,"19.94.128.0","255.255.192.0"))
   {
      return "PROXY 10.11.0.3:83"; //GFL
   };

   x = me.substring(me.lastIndexOf('.')+1) % 2;

   if (x == 1) return "PROXY 19.12.80.237:83; PROXY 19.12.64.237:83"; //Ashburn, Chicago
               return "PROXY 19.12.64.237:83; PROXY 19.12.80.237:83"; //Chicago, Ashburn
};
