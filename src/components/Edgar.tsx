import {StyleSheet, Text, View } from 'react-native';

export default function Nallely() {
  return (
    <View>
      <Text style={styles.name}>Edgar</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  name: {
    color: '#513700',
    fontSize: 50,
  },
});